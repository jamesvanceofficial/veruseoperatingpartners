// Server-only. One click ends a lead, deal or company that isn't a fit (Stage 58).
import type { SupabaseClient } from "@supabase/supabase-js";
import { dropEmail, isStoppable, normalizeEmail } from "@/modules/automation/email";
import { stopAddresses } from "@/modules/automation/leads";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { transitionStage } from "./stageTransition";

export class DisqualifyError extends Error {}
export const disqualifiedReason = (reason: string) => `Disqualified: ${reason.replace(/\s+/g, " ").trim()}`;

export type DisqualifyTarget = { leadId?: string; opportunityId?: string; orgId?: string };

async function targetOf(admin: SupabaseClient, t: DisqualifyTarget): Promise<{ orgId: string; opportunityId: string | null }> {
  if (t.leadId) {
    const { data, error } = await admin.from("leads").select("org_id, opportunity_id").eq("id", t.leadId).maybeSingle();
    if (error) throw error;
    if (data) return { orgId: data.org_id as string, opportunityId: data.opportunity_id as string | null };
  } else if (t.opportunityId) {
    const { data, error } = await admin.from("opportunities").select("org_id").eq("id", t.opportunityId).maybeSingle();
    if (error) throw error;
    if (data) return { orgId: data.org_id as string, opportunityId: t.opportunityId };
  } else if (t.orgId) {
    const { data, error } = await admin.from("organizations").select("id").eq("id", t.orgId).maybeSingle();
    if (error) throw error;
    if (data) return { orgId: data.id as string, opportunityId: null };
  }
  throw new DisqualifyError("That record is no longer there. Reload the page.");
}

/** Every open deal of the company goes to Lost with the reason, its follow-up email stops, and the company becomes inactive. Never a client's. */
export async function disqualify(admin: SupabaseClient, target: DisqualifyTarget, reason: string, changedBy: string): Promise<{ deals: number }> {
  const { orgId } = await targetOf(admin, target);
  const [org, deals, leads, contacts] = await Promise.all([
    admin.from("organizations").select("type").eq("id", orgId).single(),
    admin.from("opportunities").select("id, stage").eq("org_id", orgId),
    admin.from("leads").select("id, email").eq("org_id", orgId),
    admin.from("contacts").select("email").eq("org_id", orgId).not("email", "is", null),
  ]);
  for (const r of [org, deals, leads, contacts]) if (r.error) throw r.error;
  if (org.data!.type === "active_client" || (deals.data ?? []).some((d) => d.stage === "client")) throw new DisqualifyError("This company is a client, so it can't be disqualified.");

  // The addresses first: once they are on the stop list, nothing already due can slip out.
  await stopAddresses(admin, [...(leads.data ?? []), ...(contacts.data ?? [])].map((r) => normalizeEmail(r.email as string)));
  const { data: queued, error: queuedError } = await admin.from("automated_emails").select("id, kind").eq("org_id", orgId).eq("audience", "visitor").in("status", ["queued", "failed"]);
  if (queuedError) throw queuedError;
  for (const email of queued ?? []) if (isStoppable(email.kind as string)) await dropEmail(admin, email.id as string, "Disqualified");

  for (const deal of deals.data ?? []) {
    const { error } = await admin.from("opportunities").update({ lost_reason: disqualifiedReason(reason) }).eq("id", deal.id);
    if (error) throw error;
    await transitionStage(admin, deal.id as string, deal.stage as string, "lost", changedBy);
  }
  const { error: orgError } = await admin.from("organizations").update({ status: "inactive" }).eq("id", orgId);
  if (orgError) throw orgError;
  await reconcileFunnel(admin);
  return { deals: deals.data?.length ?? 0 };
}
