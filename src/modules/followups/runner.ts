// Server-only. The follow-up plans at work (Stage 70). Every step of every lead has at most one row in
// followup_messages, made before anything is written or sent, so no step can go out twice.
import type { SupabaseClient } from "@supabase/supabase-js";
import { WriteError, writeMessage, type Deps } from "@/modules/assistant/brain";
import { sendMail } from "@/modules/assistant/emails";
import { fill } from "@/modules/assistant/rules";
import { leadSourceName } from "@/modules/assistant/source";
import { addMessage, getForLead, startConversation, whyNot } from "@/modules/assistant/store";
import { textNotReady, whyNoText } from "@/modules/assistant/texts";
import { textsStopped } from "@/modules/assistant/textStops";
import { hasStopped } from "@/modules/automation/email";
import { bookUrl, followUpStart, isUnsorted, needsReview, type Lead } from "@/modules/automation/leads";
import { getAutomationSettings } from "@/modules/automation/settings";
import { firstName, followUp, safeText } from "@/modules/automation/templates";
import { isTimeZone } from "@/modules/automation/time";
import { saidSoFar } from "@/modules/thread/data";
import type { Enrollment, Message, Plan } from "./data";
import { dueAt, GRACE, inHours, stepNow, type Outcome, type PlanStep } from "./rules";

const HOUR = 60 * 60_000;
type Hours = { from: number; until: number; zone: string };
type Ending = { reason: string; outcome: Outcome };

const rows = <T,>({ data, error }: { data: unknown; error: unknown }): T[] => {
  if (error) throw error;
  return (data as T[] | null) ?? [];
};
const count = async (q: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> => {
  const { count: n, error } = await q;
  if (error) throw error;
  return n ?? 0;
};

/** Why a lead gets nothing more from a plan, or null while it goes on. Asked before every step and again before every send. */
export async function whyOver(admin: SupabaseClient, lead: Lead, since: string): Promise<Ending | null> {
  const other = (reason: string): Ending => ({ reason, outcome: "other" });
  if (!lead.consent_at) return other("They never ticked the agreement");
  if (isUnsorted(lead) || needsReview(lead)) return other("Waiting for your review");
  const blocked = await whyNot(admin, lead);
  if (blocked) return other(blocked);
  const { data: record, error } = await admin.from("opportunities").select("stage, path_step, organization:organizations(is_demo)").eq("id", lead.opportunity_id!).maybeSingle();
  if (error) throw error;
  const at = record as unknown as { stage: string; path_step: number; organization: { is_demo: boolean } | null } | null;
  if (!at || at.organization?.is_demo) return other("They aren't a real lead");
  if (at.stage === "nurture") return other("You parked them for later");
  if (at.stage === "client" || at.path_step >= 5) return other("They said yes");
  const email = lead.email.replace(/["\\]/g, "");
  const [replies, booked, newer, noEmail, noText] = await Promise.all([
    // The chat in which they left their details is how they came in, not an answer to us.
    count(admin.from("v_thread_items").select("id", { count: "exact", head: true }).eq("org_id", lead.org_id).eq("sender", "lead").or(`and(kind.neq.chat,at.gt."${since}"),at.gt."${new Date(Date.parse(since) + HOUR).toISOString()}"`)),
    count(admin.from("call_bookings").select("id", { count: "exact", head: true }).or(`lead_id.eq.${lead.id},and(visitor_email.eq."${email}",created_at.gte."${lead.created_at}")`)),
    lead.email ? count(admin.from("leads").select("id", { count: "exact", head: true }).eq("email", lead.email).gt("created_at", lead.created_at)) : 0,
    lead.email ? hasStopped(admin, lead.email) : false,
    lead.phone_key ? textsStopped(admin, lead.phone_key) : false,
  ]);
  if (booked) return { reason: "They booked a call", outcome: "booked" };
  if (replies) return { reason: "They replied", outcome: "replied" };
  if (noEmail || noText) return other("They asked for no more messages");
  return newer ? other("They sent a newer form") : null;
}

async function end(admin: SupabaseClient, e: Enrollment, over: Ending): Promise<void> {
  rows(await admin.from("followup_enrollments").update({ status: "stopped", stop_reason: over.reason, outcome: over.outcome, ended_at: new Date().toISOString() }).eq("id", e.id).in("status", ["active", "paused"]));
  rows(await admin.from("followup_messages").update({ state: "skipped", reason: over.reason }).eq("enrollment_id", e.id).in("state", ["writing", "waiting", "approved"]));
}

/** Puts everyone the plan is meant for on it, once. */
async function enroll(admin: SupabaseClient, plan: Plan, steps: PlanStep[], now: number): Promise<void> {
  const taken = new Set(rows<{ lead_id: string }>(await admin.from("followup_enrollments").select("id, lead_id").eq("plan_id", plan.id)).map((e) => e.lead_id));
  const add = async (lead: Lead, startsAt: string) => {
    if (taken.has(lead.id) || (await whyOver(admin, lead, startsAt))) return;
    const { error } = await admin.from("followup_enrollments").upsert({ plan_id: plan.id, lead_id: lead.id, org_id: lead.org_id, starts_at: startsAt }, { onConflict: "plan_id,lead_id", ignoreDuplicates: true });
    if (error) throw error;
  };
  if (plan.after_plan_id) {
    const done = rows<{ lead_id: string; ended_at: string }>(await admin.from("followup_enrollments").select("id, lead_id, ended_at").eq("plan_id", plan.after_plan_id).eq("status", "finished")).filter((d) => !taken.has(d.lead_id));
    for (const d of done) {
      const [lead] = rows<Lead>(await admin.from("leads").select("*").eq("id", d.lead_id));
      // Counted from the day it could first run, so turning it on late doesn't skip half of it.
      if (lead) await add(lead, [d.ended_at, plan.on_at!].sort().at(-1)!);
    }
    return;
  }
  const oldest = new Date(now - Math.max(...steps.map((s) => s.day)) * 24 * HOUR - GRACE).toISOString();
  for (const lead of rows<Lead>(await admin.from("leads").select("*").not("consent_at", "is", null).eq("quiet", false).or(`consent_at.gte."${oldest}",requalified_at.gte."${oldest}"`))) await add(lead, [followUpStart(lead), lead.consent_at!].sort((a, b) => Date.parse(a) - Date.parse(b)).at(-1)!);
}

/** The words COMPASS sent on these days before the plans, when there is no AI model to write better ones. */
export function templateText(step: 1 | 2 | 3, lead: Lead): { subject: string; body: string } {
  const t = followUp(step, { name: lead.full_name, company: lead.company_name, origin: lead.origin, bookUrl: bookUrl(lead) });
  const body = [...t.body.slice(1), ...(t.after ?? [])].map((p) => (Array.isArray(p) ? p.map((l, i) => `${i + 1}. ${l}`).join("\n") : p)).join("\n\n");
  return { subject: t.subject, body };
}

const subjectFor = (lead: Lead) => (safeText(lead.company_name) ? `A question about ${safeText(lead.company_name)}` : "A question about your business");

async function oldEmailSent(admin: SupabaseClient, lead: Lead, step: PlanStep): Promise<string | null> {
  if (!step.template) return null;
  const [mail] = rows<{ created_at: string }>(await admin.from("automated_emails").select("id, created_at").eq("dedupe_key", `followup_${step.template}:${lead.id}`));
  return mail?.created_at ?? null;
}

/** Writes what is due for one lead. Nothing is sent here. */
async function prepare(admin: SupabaseClient, deps: Deps, plan: Plan, steps: PlanStep[], e: Enrollment, lead: Lead, now: number, textOff: string | null): Promise<void> {
  const have = rows<Message>(await admin.from("followup_messages").select("*").eq("enrollment_id", e.id));
  for (const step of steps) {
    const row = have.find((m) => m.step_id === step.id);
    if (row && row.state !== "writing") continue;
    const when = stepNow(e.starts_at, step.day, now);
    if (when === "not_yet") continue;
    const save = async (values: Partial<Message>): Promise<string | null> => {
      if (row) {
        rows(await admin.from("followup_messages").update(values).eq("id", row.id).eq("state", "writing"));
        return row.id;
      }
      const made = { enrollment_id: e.id, step_id: step.id, org_id: e.org_id, lead_id: lead.id, kind: step.kind, due_at: new Date(dueAt(e.starts_at, step.day)).toISOString(), ...values };
      return rows<{ id: string }>(await admin.from("followup_messages").upsert(made, { onConflict: "enrollment_id,step_id", ignoreDuplicates: true }).select("id"))[0]?.id ?? null;
    };
    const before = await oldEmailSent(admin, lead, step);
    if (before) {
      await save({ state: "sent", sent_at: before, written_by: "template" });
      continue;
    }
    if (when === "too_late") {
      await save({ state: "skipped", reason: row?.reason ?? "Too late to be useful" });
      continue;
    }
    const noText = step.kind === "text" ? (textOff ?? (await whyNoText(admin, lead))) : null;
    if (noText) {
      await save({ state: "skipped", reason: noText.replace(/\.$/, "") });
      continue;
    }
    if (step.kind === "email" && !deps.ask && !step.template) {
      await save({ state: "skipped", reason: "The AI model wasn't connected" });
      continue;
    }
    const id = await save({ state: "writing" });
    // Somebody else's run has this one.
    if (!id) continue;
    const next = plan.send_mode === "auto" ? ("approved" as const) : ("waiting" as const);
    const finish = async (values: Partial<Message>) => void rows(await admin.from("followup_messages").update(values).eq("id", id).eq("state", "writing"));
    try {
      if (!deps.ask && step.template) await finish({ state: next, written_by: "template", ...templateText(step.template, lead) });
      else {
        const body = await writeMessage(admin, deps, { lead, business: lead.company_name, channel: step.kind, brief: step.brief, said: await saidSoFar(admin, lead.org_id) });
        await finish({ state: next, body, subject: step.kind === "email" ? subjectFor(lead) : null, reason: null });
      }
    } catch (err) {
      if (!(err instanceof WriteError)) throw err;
      // Tried again at the next run, until it is a day late.
      await finish({ reason: err.message.replace(/\.$/, "") });
    }
  }
}

/** Sends one approved message through the same two senders as every other message. */
async function send(admin: SupabaseClient, deps: Deps, m: Message, step: Pick<PlanStep, "template">, lead: Lead): Promise<void> {
  // Claimed first: whatever happens next, it can't go out a second time.
  const mine = rows(await admin.from("followup_messages").update({ state: "sent", sent_at: new Date().toISOString() }).eq("id", m.id).eq("state", "approved").select("id"));
  if (!mine.length) return;
  const s = deps.settings;
  const channel = m.kind;
  const existing = await getForLead(admin, lead.id, channel);
  const c = existing ?? (await startConversation(admin, channel, { lead_id: lead.id, org_id: lead.org_id, verified: true, can_book: true, time_zone: lead.time_zone ?? null, source: await leadSourceName(admin, lead), page: lead.conversion_page }));
  const first = !existing;
  const said =
    channel === "text"
      ? await addMessage(admin, c, "assistant", `${first ? `${fill(s.text_opening, { name: s.name, first: firstName(lead.full_name) })} ` : ""}${m.body}`, { status: "queued" })
      : await sendMail(admin, c, lead, m.written_by === "template" ? "owner" : "assistant", m.body ?? "", {
          name: s.name, subject: m.subject ?? subjectFor(lead), kind: step.template ? `followup_${step.template}` : "followup_plan", key: step.template ? `followup_${step.template}:${lead.id}` : `followup_plan:${m.id}`,
          opening: first && m.written_by === "assistant" ? fill(s.email_opening, { name: s.name }) : undefined, link: true,
        });
  rows(await admin.from("followup_messages").update({ message_id: said?.id ?? null }).eq("id", m.id));
}

/** What was handed over and then didn't go out is shown as it ended. */
async function readFailures(admin: SupabaseClient): Promise<void> {
  const failed = rows<{ id: string; message: { error: string | null } }>(await admin.from("followup_messages").select("id, message:assistant_messages!inner(status, error)").eq("state", "sent").eq("message.status", "failed"));
  for (const f of failed) rows(await admin.from("followup_messages").update({ state: "skipped", reason: (f.message.error ?? "It didn't go out").replace(/^Not sent: /, "") }).eq("id", f.id));
}

export async function runFollowUps(admin: SupabaseClient, deps: Deps, now = Date.now()): Promise<void> {
  const plans = rows<Plan>(await admin.from("followup_plans").select("*").not("on_at", "is", null).order("created_at").order("after_plan_id", { nullsFirst: true }));
  await readFailures(admin);
  if (!plans.length) return;
  const settings = (await getAutomationSettings(admin));
  const textOff = deps.settings.text_on ? await textNotReady(admin, deps.settings) : "Texts are switched off";
  const hoursOf = (lead: Lead): Hours => ({ from: settings.followup_from_hour, until: settings.followup_until_hour, zone: isTimeZone(lead.time_zone) ? lead.time_zone : "America/New_York" });
  for (const plan of plans) {
    const steps = rows<PlanStep>(await admin.from("followup_steps").select("id, plan_id, day, kind, brief, template, removed_at").eq("plan_id", plan.id).is("removed_at", null).order("day").order("created_at"));
    if (!steps.length) continue;
    await enroll(admin, plan, steps, now);
    for (const e of rows<Enrollment>(await admin.from("followup_enrollments").select("*").eq("plan_id", plan.id).in("status", ["active", "paused"]).order("starts_at"))) {
      // One lead's trouble must not hold up the others.
      try {
        const [lead] = rows<Lead>(await admin.from("leads").select("*").eq("id", e.lead_id));
        if (!lead) continue;
        const over = await whyOver(admin, lead, e.starts_at);
        if (over) {
          await end(admin, e, over);
          continue;
        }
        if (e.status === "paused") continue;
        await prepare(admin, deps, plan, steps, e, lead, now, textOff);
        const made = rows<Message>(await admin.from("followup_messages").select("*").eq("enrollment_id", e.id));
        const h = hoursOf(lead);
        if (inHours(new Date(now), h.zone, h.from, h.until)) {
          // One at a time, a day's worth apart even when two were approved together.
          const last = Math.max(0, ...made.filter((m) => m.state === "sent" && m.sent_at).map((m) => Date.parse(m.sent_at!)));
          const ready = made.filter((m) => m.state === "approved").sort((a, b) => a.due_at.localeCompare(b.due_at))[0];
          if (ready && now - last > 20 * HOUR) await send(admin, deps, ready, rows<PlanStep>(await admin.from("followup_steps").select("id, template").eq("id", ready.step_id))[0] ?? { template: null }, lead);
        }
        const open = steps.some((s) => !made.some((m) => m.step_id === s.id)) || made.some((m) => m.state === "writing" || m.state === "waiting" || m.state === "approved");
        if (!open) rows(await admin.from("followup_enrollments").update({ status: "finished", ended_at: new Date(now).toISOString() }).eq("id", e.id).eq("status", "active"));
      } catch (err) {
        console.error(`[follow-ups] one lead failed:`, err instanceof Error ? err.message : JSON.stringify(err));
      }
    }
  }
}

/** Three days without an answer: the first plan takes over. Returns why it can't, or null once it has. */
export async function handToPlan(admin: SupabaseClient, lead: Lead, now = new Date()): Promise<string | null> {
  const [plan] = rows<Plan>(await admin.from("followup_plans").select("*").eq("key", "new_lead"));
  if (!plan?.on_at) return "Your follow-up plans are paused";
  const [there] = rows<Enrollment>(await admin.from("followup_enrollments").select("*").eq("plan_id", plan.id).eq("lead_id", lead.id));
  if (there?.status === "active" || there?.status === "finished") return null;
  if (there?.status === "stopped") return `Their plan already ended: ${(there.stop_reason ?? "it was stopped").replace(/\.$/, "")}`;
  const over = await whyOver(admin, lead, now.toISOString());
  if (over) return over.reason;
  if (there) rows(await admin.from("followup_enrollments").update({ status: "active" }).eq("id", there.id).eq("status", "paused"));
  else rows(await admin.from("followup_enrollments").upsert({ plan_id: plan.id, lead_id: lead.id, org_id: lead.org_id, starts_at: now.toISOString() }, { onConflict: "plan_id,lead_id", ignoreDuplicates: true }));
  return null;
}
