// Server-only. The text channel: who may be texted, the first text, the
// queue, and what comes back. A text goes out only from sendQueuedTexts(), which
// checks everything again at that moment.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lead } from "@/modules/automation/leads";
import { firstName } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { isQualified } from "@/modules/qualify/rules";
import { respond, type Deps } from "./brain";
import { channelError, inTurn } from "./limits";
import { fill, mayTextNow, textKeyword } from "./rules";
import { leadSourceName } from "./source";
import { addMessage, getConversation, getForLead, getLead, startConversation, update, whyNot } from "./store";
import { startTexts, stopTexts, textsStopped } from "./textStops";
import { OPTED_OUT, readTwilio, sendText, TwilioError, type Fetch, type TwilioAccount } from "./twilio";
import type { AssistantSettings, Conversation, Message } from "./types";

const DAY = 86_400_000;
const MAX_ATTEMPTS = 4;
export const TWILIO_HOOK = `${SITE_URL}/api/hooks/twilio`;

/** Texting needs all of: a Twilio account, an approved registration, and the switch. Null when it may be on. */
export async function textNotReady(admin: SupabaseClient, s: Pick<AssistantSettings, "text_approved_at">): Promise<string | null> {
  if (!(await readTwilio(admin))) return "Connect Twilio in Settings > Integrations before you turn texts on.";
  return s.text_approved_at ? null : "The phone companies haven't approved your registration yet. Press Test on the Twilio card to check.";
}

/** The agreement on their own form is the only thing that allows a text. */
export async function whyNoText(admin: SupabaseClient, lead: Lead): Promise<string | null> {
  if (!lead.consent_at) return "They never agreed to texts";
  if (!lead.phone_key || lead.phone_key.length !== 10) return "No US phone number";
  if (await textsStopped(admin, lead.phone_key)) return "They asked for no more texts";
  return whyNot(admin, lead);
}

/** One phone gets one first text, whatever number of leads share it. */
async function phoneHasConversation(admin: SupabaseClient, phoneKey: string): Promise<boolean> {
  const { data, error } = await admin.from("leads").select("id").eq("phone_key", phoneKey);
  if (error) throw error;
  const { data: talks, error: talkError } = await admin.from("assistant_conversations").select("id").eq("channel", "text").in("lead_id", (data ?? []).map((l) => l.id as string)).limit(1);
  if (talkError) throw talkError;
  return Boolean(talks?.length);
}

/** The first text to everyone who sent a qualifying form since texts were switched on. */
export async function startNewTexts(admin: SupabaseClient, deps: Deps, now = new Date()): Promise<number> {
  const s = deps.settings;
  if (!s.text_on || !s.text_on_at || (await textNotReady(admin, s))) return 0;
  const from = new Date(Math.max(Date.parse(s.text_on_at), now.getTime() - DAY)).toISOString();
  const { data, error } = await admin.from("leads").select("*").gte("consent_at", from).not("phone_key", "is", null).limit(200);
  if (error) throw error;
  let started = 0;
  for (const lead of (data ?? []) as Lead[]) {
    if (isQualified(lead.business_role) !== true || !lead.phone_key || (await phoneHasConversation(admin, lead.phone_key)) || (await whyNoText(admin, lead))) continue;
    const { data: booked, error: bookedError } = await admin.from("call_bookings").select("id").eq("lead_id", lead.id).eq("status", "booked").limit(1);
    if (bookedError) throw bookedError;
    if (booked?.length) continue;
    const c = await startConversation(admin, "text", { lead_id: lead.id, org_id: lead.org_id, verified: true, can_book: true, time_zone: lead.time_zone ?? null, source: await leadSourceName(admin, lead), page: lead.conversion_page });
    await addMessage(admin, c, "assistant", fill(s.text_opening, { name: s.name, first: firstName(lead.full_name) }), { status: "queued" });
    started++;
  }
  return started;
}

const RETRY_AFTER = 5 * 60_000;

/** Sends what is waiting, when the hour is right where they live. Safe to run at any time. */
export async function sendQueuedTexts(admin: SupabaseClient, deps: Deps, send?: Fetch, now = new Date()): Promise<number> {
  if (!deps.settings.text_on || (await textNotReady(admin, deps.settings))) return 0;
  const account = (await readTwilio(admin)) as TwilioAccount;
  const { data, error } = await admin.from("assistant_messages").select("*").in("sender", ["assistant", "owner"]).in("status", ["queued", "sending"]).order("created_at", { ascending: true }).limit(100);
  if (error) throw error;
  let sent = 0;
  for (const m of (data ?? []) as Message[]) {
    const c = await getConversation(admin, m.conversation_id);
    if (c?.channel !== "text") continue;
    const finish = async (change: Partial<Message>) => {
      const { error: e } = await admin.from("assistant_messages").update(change).eq("id", m.id);
      if (e) throw e;
    };
    // Cut off mid-send: it may have gone out, and nobody gets the same text twice.
    if (m.status === "sending") {
      if (now.getTime() - Date.parse(m.attempted_at ?? "") > RETRY_AFTER) await finish({ status: "failed", error: "Interrupted while sending. It may have arrived." });
      continue;
    }
    if (m.attempted_at && now.getTime() - Date.parse(m.attempted_at) < RETRY_AFTER) continue;
    const lead = await getLead(admin, c.lead_id);
    const why = c.status === "stopped" ? "They asked us to stop" : lead ? await whyNoText(admin, lead) : "The lead is gone";
    if (why || !lead) {
      await finish({ status: "failed", error: `Not sent: ${why}` });
      continue;
    }
    if (now.getTime() - Date.parse(m.created_at) > 2 * DAY) {
      await finish({ status: "failed", error: "Not sent: too late to be useful" });
      continue;
    }
    if (!mayTextNow(c.time_zone ?? lead.time_zone, now)) continue;
    const { data: claimed, error: claimError } = await admin.from("assistant_messages").update({ status: "sending", attempts: m.attempts + 1, attempted_at: now.toISOString() }).eq("id", m.id).eq("status", "queued").eq("attempts", m.attempts).select("id");
    if (claimError) throw claimError;
    if (!claimed?.length) continue;
    try {
      const sid = await sendText(account, `+1${lead.phone_key}`, m.body.slice(0, 1500), TWILIO_HOOK, send);
      await finish({ status: "sent", provider_id: sid, error: null });
      sent++;
    } catch (err) {
      const message = err instanceof Error ? err.message : "Twilio didn't answer";
      if (err instanceof TwilioError && err.code === OPTED_OUT) {
        await finish({ status: "failed", error: "Not sent: they asked the phone company for no more texts" });
        await stopTexts(admin, lead.phone_key!);
        continue;
      }
      // Only a clear refusal is tried again: with no answer at all, it may have gone out.
      const again = err instanceof TwilioError && m.attempts + 1 < MAX_ATTEMPTS;
      await finish({ status: again ? "queued" : "failed", error: message });
      await channelError(admin, "Text", `Twilio didn't send a text: ${message}`);
    }
  }
  return sent;
}

export type Inbound = { sid: string; from: string; body: string; optOutType: string | null };

/** One text from someone. Twilio itself answers STOP, START and HELP, so those are recorded and never answered here. */
export async function takeText(admin: SupabaseClient, deps: Deps, m: Inbound): Promise<void> {
  const key = m.from.replace(/\D/g, "").slice(-10);
  if (key.length !== 10) return;
  const keyword = textKeyword(m.body, m.optOutType);
  if (keyword === "STOP") await stopTexts(admin, key);
  if (keyword === "START") await startTexts(admin, key);
  const { data, error } = await admin.from("leads").select("*").eq("phone_key", key).order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  const leads = (data ?? []) as Lead[];
  // The person we were already texting, otherwise the newest lead with this number.
  let c: Conversation | null = null;
  for (const lead of leads) if ((c = await getForLead(admin, lead.id, "text"))) break;
  if (!c) {
    if (!leads[0]) return;
    c = await startConversation(admin, "text", { lead_id: leads[0].id, org_id: leads[0].org_id, verified: true, can_book: isQualified(leads[0].business_role) !== false, time_zone: leads[0].time_zone ?? null, source: await leadSourceName(admin, leads[0]), ...(keyword === "STOP" ? { status: "stopped", status_reason: "They asked us to stop texting" } : {}) });
  }
  if (!(await addMessage(admin, c, "lead", m.body || "(no words)", { provider_id: m.sid }))) return;
  if (keyword === "STOP") return update(admin, c.id, { status: "stopped", status_reason: "They asked us to stop texting" });
  if (keyword === "START") return c.status === "stopped" ? update(admin, c.id, { status: "active", status_reason: "They texted START" }) : undefined;
  if (keyword === "HELP") return;
  await answerText(admin, deps, c);
}

export async function answerText(admin: SupabaseClient, deps: Deps, c: Conversation): Promise<void> {
  await inTurn(c.id, async () => {
    if (!deps.settings.text_on || !deps.ask) {
      // Nobody is answering, so a stop still counts and the owner hears about the rest.
      const { reply } = await respond(admin, c, { ...deps, ask: null });
      return void reply;
    }
    const { reply } = await respond(admin, c, deps);
    if (reply) await addMessage(admin, c, "assistant", reply, { status: "queued" });
  });
}

/** Twilio's report on a text we sent. */
export async function textReport(admin: SupabaseClient, sid: string, status: string, code: string | null): Promise<void> {
  const to = status === "delivered" ? "delivered" : status === "undelivered" || status === "failed" ? "failed" : null;
  if (!to) return;
  const { error } = await admin.from("assistant_messages").update({ status: to, ...(to === "failed" ? { error: `Not delivered${code ? ` (Twilio ${code})` : ""}` } : {}) }).eq("provider_id", sid).in("sender", ["assistant", "owner"]);
  if (error) throw error;
}

