// Server-only. The email channel: the
// two "pick up where you left off" emails, and replies. Everything goes out through
// the one sender in automation/email.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Draft } from "@/modules/assessments/drafts";
import { deliverEmail, queueEmail } from "@/modules/automation/email";
import { bookUrl, isStillWaiting, type Lead } from "@/modules/automation/leads";
import { firstName, pickUp, type EmailContent } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { respond, type Deps } from "./brain";
import { inTurn } from "./limits";
import { emailOn } from "./setup";
import { addMessage, whyNot } from "./store";
import type { Conversation, Message } from "./types";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** Saves and sends one email of a conversation, from the assistant or from the owner. */
export async function sendMail(admin: SupabaseClient, c: Conversation, lead: Lead, from: "assistant" | "owner", text: string, o: { name: string; opening?: string; subject: string; kind: string; key?: string; /** Adds the button to pick a call time. */ link?: boolean }): Promise<Message | null> {
  const message = await addMessage(admin, c, from, text, { status: "queued" });
  if (!message) return null;
  const first = firstName(lead.full_name);
  const content: EmailContent = {
    subject: o.subject,
    body: [first ? `Hi ${first},` : "Hi,", ...(o.opening ? [o.opening] : []), ...text.split(/\n{2,}/)],
    ...(from === "assistant" || o.link ? { links: [{ label: "Pick a time for a call with James", url: bookUrl(lead) }] } : {}),
    ...(from === "assistant" ? { signature: `${o.name}, AI assistant to James Vance` } : {}),
  };
  const id = await queueEmail(admin, { key: o.key ?? `${o.kind}:${message.id}`, kind: o.kind, audience: "visitor", to: lead.email, stopToken: lead.stop_token, orgId: lead.org_id, leadId: lead.id, opportunityId: lead.opportunity_id, content, expiresAt: new Date(Date.now() + DAY), ...(from === "assistant" ? { fromName: `${o.name}, VERUS Operating Partners` } : {}) });
  await admin.from("assistant_messages").update(id ? { email_id: id } : { status: "failed", error: "Already sent" }).eq("id", message.id);
  if (id) await deliverEmail(admin, id);
  return message;
}

/** Copies what became of each email onto its message. */
export async function readMailStates(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.from("assistant_messages").select("id, email_id").eq("status", "queued").not("email_id", "is", null);
  if (error) throw error;
  for (const m of data ?? []) {
    const { data: mail } = await admin.from("automated_emails").select("status, error").eq("id", m.email_id).maybeSingle();
    if (mail?.status === "sent") await admin.from("assistant_messages").update({ status: "sent", error: null }).eq("id", m.id);
    if (mail?.status === "stopped" || mail?.status === "failed") await admin.from("assistant_messages").update({ ...(mail.status === "stopped" ? { status: "failed" } : {}), error: mail.error ?? "Not sent" }).eq("id", m.id);
  }
}

/** 30 minutes after someone's last answer, and once more the next day, while their assessment is unfinished. */
export async function sendPickUps(admin: SupabaseClient, on: boolean, now = new Date()): Promise<number> {
  if (!on) return 0;
  let queued = 0;
  for (const [step, wait] of [[1, 30 * MINUTE], [2, DAY]] as const) {
    const { data, error } = await admin.from("assessment_drafts").select("*").is("finished_at", null).lte("last_answer_at", new Date(now.getTime() - wait).toISOString()).gte("last_answer_at", new Date(now.getTime() - wait - (step === 1 ? DAY - 30 * MINUTE : DAY)).toISOString());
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
