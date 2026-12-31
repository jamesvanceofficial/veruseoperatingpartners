// Server-only. The email channel: follow-ups to leads who haven't booked, the
// two "pick up where you left off" emails, and replies. Everything goes out through
// the one sender in automation/email.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draft } from "@/modules/assessments/drafts";
import { deliverEmail, queueEmail } from "@/modules/automation/email";
import { bookUrl, followUpStart, isStillWaiting, type Lead } from "@/modules/automation/leads";
import { getAutomationSettings } from "@/modules/automation/settings";
import { firstName, pickUp, safeText, type EmailContent } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { respond, writeFollowUp, type Deps } from "./brain";
import { inTurn } from "./limits";
import { fill, followUpDue, sequenceDays } from "./rules";
import { emailOn } from "./setup";
import { leadSourceName } from "./source";
import { addMessage, getForLead, startConversation, whyNot } from "./store";
import type { Conversation, Message } from "./types";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

async function emailConversation(admin: SupabaseClient, lead: Lead): Promise<Conversation> {
  return (await getForLead(admin, lead.id, "email")) ?? startConversation(admin, "email", { lead_id: lead.id, org_id: lead.org_id, verified: true, can_book: true, time_zone: lead.time_zone ?? null, source: await leadSourceName(admin, lead), page: lead.conversion_page });
}

/** Saves and sends one email of a conversation, from the assistant or from the owner. */
export async function sendMail(admin: SupabaseClient, c: Conversation, lead: Lead, from: "assistant" | "owner", text: string, o: { name: string; opening?: string; subject: string; kind: string; key?: string }): Promise<Message | null> {
  const message = await addMessage(admin, c, from, text, { status: "queued" });
  if (!message) return null;
  const first = firstName(lead.full_name);
  const content: EmailContent = {
    subject: o.subject,
    body: [first ? `Hi ${first},` : "Hi,", ...(o.opening ? [o.opening] : []), ...text.split(/\n{2,}/)],
    ...(from === "assistant" ? { links: [{ label: "Pick a time for a call with James", url: bookUrl(lead) }], signature: `${o.name}, AI assistant to James Vance` } : {}),
  };
  const id = await queueEmail(admin, { key: o.key ?? `${o.kind}:${message.id}`, kind: o.kind, audience: "visitor", to: lead.email, stopToken: lead.stop_token, orgId: lead.org_id, leadId: lead.id, opportunityId: lead.opportunity_id, content, expiresAt: new Date(Date.now() + DAY), ...(from === "assistant" ? { fromName: `${o.name}, VERUS Operating Partners` } : {}) });
  await admin.from("assistant_messages").update(id ? { email_id: id } : { status: "failed", error: "Already sent" }).eq("id", message.id);
  if (id) await deliverEmail(admin, id);
  return message;
}

/** Copies what became of each email onto its message. */
export async function readMailStates(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.from("assistant_messages").select("id, email_id").eq("status", "queued").not("email_id", "is", null).limit(100);
  if (error) throw error;
  for (const m of data ?? []) {
    const { data: mail } = await admin.from("automated_emails").select("status, error").eq("id", m.email_id).maybeSingle();
    if (mail?.status === "sent") await admin.from("assistant_messages").update({ status: "sent", error: null }).eq("id", m.id);
    if (mail?.status === "stopped" || mail?.status === "failed") await admin.from("assistant_messages").update({ ...(mail.status === "stopped" ? { status: "failed" } : {}), error: mail.error ?? "Not sent" }).eq("id", m.id);
  }
}

/** Follow-ups to leads who agreed on a form and haven't booked. Never on a day of the day 1, 3 and 7 emails. */
export async function sendFollowUps(admin: SupabaseClient, deps: Deps, now = new Date()): Promise<number> {
  const s = deps.settings;
  if (!emailOn(deps) || !s.max_followups) return 0;
  const auto = await getAutomationSettings(admin);
  const zone = auto.booking_time_zone;
  const oldest = new Date(now.getTime() - (Math.max(...s.followup_days) + 6) * DAY).toISOString();
  const { data, error } = await admin.from("leads").select("*").not("consent_at", "is", null).gte("consent_at", oldest).limit(500);
  if (error) throw error;
  let sent = 0;
  for (const lead of (data ?? []) as Lead[]) {
    const c = await getForLead(admin, lead.id, "email");
    if (c && (c.taken_over_at || c.status !== "active")) continue;
    const { data: mails, error: mailError } = await admin.from("automated_emails").select("kind, created_at, status").eq("lead_id", lead.id).limit(200);
    if (mailError) throw mailError;
    const rows = (mails ?? []) as { kind: string; created_at: string; status: string }[];
    const ours = rows.filter((m) => m.kind === "assistant_followup").map((m) => m.created_at).sort();
    const theirs = rows.filter((m) => m.kind.startsWith("followup_"));
    const start = [followUpStart(lead), lead.consent_at!].sort().at(-1)!;
    const taken = sequenceDays({ start: followUpStart(lead), days: [auto.followup_first_days, auto.followup_second_days, auto.followup_third_days], on: auto.followup_enabled }, theirs.map((m) => Number(m.kind.slice(-1))), zone);
    // Whatever really went out counts, whatever the plan said; so does a pick-up email.
    const lastSentAt = [...ours, ...theirs.map((m) => m.created_at), ...rows.filter((m) => m.kind.startsWith("pickup_")).map((m) => m.created_at)].sort().at(-1) ?? null;
    const number = followUpDue({ start, days: s.followup_days, max: s.max_followups, sentCount: ours.length, lastSentAt, taken, zone, now });
    if (!number || (await whyNot(admin, lead)) || !(await isStillWaiting(admin, lead))) continue;
    const talk = c ?? (await emailConversation(admin, lead));
    const text = await writeFollowUp(admin, talk, lead, number, deps);
    if (!text) continue;
    const company = safeText(lead.company_name);
    await sendMail(admin, talk, lead, "assistant", text, { name: s.name, opening: ours.length ? undefined : fill(s.email_opening, { name: s.name }), subject: company ? `A question about ${company}` : "A question about your business", kind: "assistant_followup", key: `assistant_followup_${number}:${lead.id}:${start.slice(0, 10)}` });
    sent++;
  }
  return sent;
}

/** 30 minutes after someone's last answer, and once more the next day, while their assessment is unfinished. */
export async function sendPickUps(admin: SupabaseClient, on: boolean, now = new Date()): Promise<number> {
  if (!on) return 0;
  let queued = 0;
  for (const [step, wait] of [[1, 30 * MINUTE], [2, DAY]] as const) {
    const { data, error } = await admin.from("assessment_drafts").select("*").is("finished_at", null).lte("last_answer_at", new Date(now.getTime() - wait).toISOString()).gte("last_answer_at", new Date(now.getTime() - wait - (step === 1 ? DAY - 30 * MINUTE : DAY)).toISOString()).limit(200);
    if (error) throw error;
    for (const draft of (data ?? []) as Draft[]) {
      const { data: row, error: leadError } = await admin.from("leads").select("*").eq("id", draft.lead_id).maybeSingle();
      if (leadError) throw leadError;
      const lead = row as Lead | null;
      if (!lead || !(await pickUpApplies(admin, draft, lead))) continue;
      const id = await queueEmail(admin, { key: `pickup_${step}:${draft.id}`, kind: `pickup_${step}`, audience: "visitor", to: lead.email, stopToken: lead.stop_token, orgId: lead.org_id, leadId: lead.id, opportunityId: lead.opportunity_id, content: pickUp(step, { name: lead.full_name, done: Object.keys(draft.answers).length, url: `${SITE_URL}/scan/${draft.token}` }), expiresAt: new Date(now.getTime() + 12 * 60 * MINUTE) });
      if (!id) continue;
      queued++;
      await deliverEmail(admin, id);
    }
  }
  return queued;
}

/** The form behind it was theirs, they agreed, and nothing has overtaken it. */
export async function pickUpApplies(admin: SupabaseClient, draft: Pick<Draft, "form_token" | "finished_at">, lead: Lead): Promise<boolean> {
  return !draft.finished_at && draft.form_token === lead.booking_token && Boolean(lead.consent_at) && !(await whyNot(admin, lead)) && (await isStillWaiting(admin, lead));
}

/** Answers a reply that came in by email. */
export async function answerMail(admin: SupabaseClient, deps: Deps, c: Conversation, lead: Lead): Promise<void> {
  await inTurn(c.id, async () => {
    const { reply } = await respond(admin, c, emailOn(deps) ? deps : { ...deps, ask: null });
    if (reply && emailOn(deps)) await sendMail(admin, c, lead, "assistant", reply, { name: deps.settings.name, subject: "Re: your message to VERUS", kind: "assistant_reply" });
  });
}
