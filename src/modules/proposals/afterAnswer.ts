// Server-only. Everything that follows a proposal being accepted or
// declined (Stage 58). Each step checks for its own earlier work, so
// running it again does nothing twice: the background job picks up any
// answer whose steps were cut short.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addBusinessDays } from "@/modules/automation/businessDays";
import { adminContact, deliverEmail, queueEmail } from "@/modules/automation/email";
import { hasStopped } from "@/modules/automation/email";
import type { AutomationSettings } from "@/modules/automation/settings";
import { proposalAccepted, proposalReminder, staffProposalAccepted, staffProposalDeclined, staffProposalUnsigned } from "@/modules/automation/templates";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { insertPackage } from "@/modules/buildPackages/data";
import { planFromProposal } from "@/modules/buildPackages/generatePlan";
import { advanceDeal } from "@/modules/opportunities/stageTransition";
import { createTask } from "@/modules/tasks/data";
import { ownerToday } from "@/shared/ownerTime";
import { basisOf, getProposalPackage } from "./data";
import { payButtonLabel } from "./paymentPlan";
import { proposalStepsDue } from "./reminders";
import { ensureSchedule } from "./schedule";
import type { Proposal } from "./types";

const DAY = 24 * 60 * 60_000;
export const proposalUrl = (p: Pick<Proposal, "share_token">) => `${SITE_URL}/proposal/${p.share_token}`;
const staffUrl = (p: Pick<Proposal, "id">) => `${SITE_URL}/proposals/${p.id}`;

async function load(admin: SupabaseClient, id: string): Promise<Proposal | null> {
  const { data, error } = await admin.from("proposals").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data as Proposal | null;
}

/** Tier, price, payment split, phases and support tier come from the proposal as signed. Links an existing package instead of making a second. */
async function ensurePackage(admin: SupabaseClient, p: Proposal): Promise<string | null> {
  const existing = await getProposalPackage(admin, p);
  if (existing) return existing.id;
  if (!p.build_tier) return null;
  const basis = await basisOf(admin, p);
  const plan = planFromProposal({ scopeText: p.scope_of_work_text, includedText: p.included_text, buildTier: p.build_tier, ranked: basis?.ranked ?? [], operationalNeeds: basis?.operationalNeeds ?? null });
  const created = await insertPackage(
    admin,
    {
      org_id: p.org_id,
      opportunity_id: p.opportunity_id,
      assessment_id: p.assessment_id,
      proposal_id: p.id,
      tier: p.build_tier,
      support_tier: p.support_tier,
      status: "sold",
      price: p.build_price,
      deposit_amount: p.deposit_amount,
      balance_amount: p.balance_amount,
    },
    plan
  );
  if (created.ok) return created.id;
  if (created.duplicate) return (await getProposalPackage(admin, p))?.id ?? null;
  throw new Error(created.error);
}

/** Stage 59 — whoever signs is a client. Never the demo company, and nothing changes it back. */
async function makeActiveClient(admin: SupabaseClient, orgId: string): Promise<void> {
  const { error } = await admin.from("organizations").update({ type: "active_client" }).eq("id", orgId).eq("is_demo", false);
  if (error) throw error;
}

async function ensureKickoffTask(admin: SupabaseClient, p: Proposal): Promise<void> {
  if (p.kickoff_task_id) return;
  const owner = await adminContact(admin);
  const taskId = await createTask(admin, {
    title: "Schedule kickoff",
    description: `${p.company_name} accepted their proposal. Set the kickoff call: ${staffUrl(p)}`,
    projectId: null,
    orgId: p.org_id,
    assignee: owner.id,
    priority: "high",
    status: "open",
    dueDate: addBusinessDays(ownerToday(), 2),
    notes: null,
    internal: true,
  });
  const { data, error } = await admin.from("proposals").update({ kickoff_task_id: taskId }).eq("id", p.id).is("kickoff_task_id", null).select("id");
  if (error) throw error;
  if (!data?.length) await admin.from("tasks").delete().eq("id", taskId); // another run made one first
}

/**
 * Does whatever an accepted or declined proposal still needs. `byStaff`
 * leaves out the client's confirmation: they didn't sign on the page.
 */
export async function finishAnswer(admin: SupabaseClient, id: string, byStaff: string | null = null): Promise<void> {
  const p = await load(admin, id);
  if (!p || p.answered_done_at || (p.status !== "accepted" && p.status !== "declined")) return;
  const answeredAt = p.status === "accepted" ? p.accepted_at : p.declined_at;
  const common = { orgId: p.org_id, opportunityId: p.opportunity_id, expiresAt: new Date(Date.now() + 3 * DAY) };
  const stamp = Date.parse(answeredAt ?? "") || 0;
  const emails: (string | null)[] = [];

  if (p.status === "accepted") {
    await advanceDeal(admin, p.opportunity_id, "proposal_accepted", byStaff);
    await makeActiveClient(admin, p.org_id);
    await ensurePackage(admin, p);
    await ensureKickoffTask(admin, p);
    await ensureSchedule(admin, p);
    if (p.signed_name && p.client_email) {
      emails.push(
        await queueEmail(admin, {
          ...common,
          key: `proposal_accepted:${p.id}:${stamp}`,
          kind: "proposal_accepted",
          audience: "client",
          to: p.client_email,
          content: proposalAccepted({ name: p.client_name ?? p.signed_name, company: p.company_name, proposalUrl: proposalUrl(p), paymentUrl: p.payment_link, payLabel: payButtonLabel(p.payment_terms) }),
        })
      );
    }
    if (!byStaff) {
      emails.push(
        await queueEmail(admin, {
          ...common,
          key: `staff_proposal_accepted:${p.id}:${stamp}`,
          kind: "staff_proposal_accepted",
          audience: "staff",
          content: staffProposalAccepted({ company: p.company_name, signedName: p.signed_name, signedTitle: p.signed_title, hasPaymentLink: Boolean(p.payment_link), clientEmail: p.client_email, url: staffUrl(p) }),
        })
      );
    }
  } else {
    await advanceDeal(admin, p.opportunity_id, "proposal_declined", byStaff, p.decline_reason?.trim() ? `they declined the proposal (${p.decline_reason.trim().slice(0, 200)})` : undefined);
    if (!byStaff) {
      emails.push(
        await queueEmail(admin, {
          ...common,
          key: `staff_proposal_declined:${p.id}:${stamp}`,
          kind: "staff_proposal_declined",
          audience: "staff",
          content: staffProposalDeclined({ company: p.company_name, reason: p.decline_reason, url: staffUrl(p) }),
        })
      );
    }
  }

  const { error } = await admin.from("proposals").update({ answered_done_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
  await reconcileFunnel(admin);
  for (const emailId of emails) if (emailId) await deliverEmail(admin, emailId);
}

/** For the background job: answers whose steps never finished. The two minutes leave the request that recorded the answer to do it first. */
export async function finishOpenAnswers(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.from("proposals").select("id, accepted_at, declined_at").in("status", ["accepted", "declined"]).is("answered_done_at", null).limit(50);
  if (error) throw error;
  for (const row of data ?? []) {
    if (Date.now() - Date.parse((row.accepted_at ?? row.declined_at ?? "") as string) < 2 * 60_000) continue;
    try {
      await finishAnswer(admin, row.id as string);
    } catch (err) {
      console.error(`[proposals] answer ${row.id} not finished:`, err instanceof Error ? err.message : JSON.stringify(err));
    }
  }
}

/** For the background job: reminds the client twice, then tells the owner. */
export async function queueProposalReminders(admin: SupabaseClient, s: AutomationSettings, now: number): Promise<void> {
  if (!s.proposal_reminders_enabled) return;
  const { data, error } = await admin.from("proposals").select("*, opportunity:opportunities(stage)").eq("status", "sent").is("share_token_revoked_at", null).limit(500);
  if (error) throw error;
  for (const row of data ?? []) {
    const { opportunity, ...rest } = row as Proposal & { opportunity: { stage: string } | null };
    const p = rest as Proposal;
    for (const step of proposalStepsDue(p, s, now)) {
      const common = { key: `${step}:${p.id}:${Date.parse(p.sent_at!)}`, kind: step, orgId: p.org_id, opportunityId: p.opportunity_id };
      if (step === "staff_proposal_unsigned") {
        await queueEmail(admin, { ...common, audience: "staff", expiresAt: new Date(now + 3 * DAY), content: staffProposalUnsigned({ company: p.company_name, days: Math.floor((now - Date.parse(p.sent_at!)) / DAY), clientEmail: p.client_email, url: staffUrl(p) }) });
        continue;
      }
      if (!p.client_email || opportunity?.stage === "lost" || (await hasStopped(admin, p.client_email))) continue;
      await queueEmail(admin, {
        ...common,
        audience: "visitor",
        to: p.client_email,
        stopToken: p.stop_token,
        expiresAt: new Date(now + DAY / 2),
        content: proposalReminder(step === "proposal_reminder_1" ? 1 : 2, { name: p.client_name ?? "", company: p.company_name, url: proposalUrl(p) }),
      });
    }
  }
}

/** True while a queued reminder, or the proposal's own email, still applies: checked again right before a late or retried send. */
export async function reminderStillApplies(admin: SupabaseClient, dedupeKey: string): Promise<boolean> {
  const [, id, sentAt] = dedupeKey.split(":");
  const p = await load(admin, id);
  return Boolean(p && p.status === "sent" && !p.share_token_revoked_at && String(Date.parse(p.sent_at ?? "")) === sentAt);
}
