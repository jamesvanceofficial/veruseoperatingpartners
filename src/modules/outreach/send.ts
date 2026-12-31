// Server-only. Sends outreach, one email at a time, only while everything
// allows it: a connected email service with a verified domain, a running
// campaign, office hours on a working day, the day's limit, and a prospect
// nothing has happened to. Every email is recorded before it is sent, so no
// step can reach one person twice.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminContact } from "@/modules/automation/email";
import { dateIn, zonedToUtc } from "@/modules/automation/time";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { knownAddresses } from "./importer";
import { outreachProvider, sendingLock, type OutreachProvider } from "./provider";
import { dailyLimit, fillIn, isDone, isTestAddress, minutesLeft, nextGap, outreachFooter, OUTREACH_ZONE, REMOVED_LABELS } from "./rules";
import { getOutreachSettings } from "./settings";
import { prospectLink, prospectStopLink, stopSequence } from "./state";
import type { Enrollment, Message, Prospect, Step } from "./types";

const DAY = 86_400_000;
const MAX_TRIES = 3;
const STUCK_MS = 10 * 60_000;
const RETRY_MS = 30 * 60_000;

export function buildEmail(step: Pick<Step, "subject" | "body" | "number">, p: Pick<Prospect, "first_name" | "company" | "link_token" | "stop_token">): { subject: string; text: string; stopUrl: string } {
  const stopUrl = prospectStopLink(p);
  return { subject: fillIn(step.subject, p, "").replace(/\s+/g, " ").trim(), text: fillIn(step.body.trim(), p, prospectLink(p, step.number)) + outreachFooter(stopUrl), stopUrl };
}

export type RunResult = { sent: number; note: string };

/** One pass. Sends at most one email, then waits an uneven while. */
export async function runOutreach(admin: SupabaseClient, o: { provider?: OutreachProvider | null; now?: Date; random?: () => number } = {}): Promise<RunResult> {
  const now = o.now ?? new Date();
  const provider = o.provider === undefined ? outreachProvider() : o.provider;
  const result = await pass(admin, provider, now, o.random ?? Math.random);
  const { error } = await admin.from("outreach_settings").update({ last_run_at: now.toISOString(), last_run_note: result.note }).eq("id", 1);
  if (error) throw error;
  return result;
}

async function pass(admin: SupabaseClient, provider: OutreachProvider | null, now: Date, random: () => number): Promise<RunResult> {
  const lock = await sendingLock(provider);
  if (lock || !provider) return { sent: 0, note: lock ?? "" };
  const { data: running, error } = await admin.from("outreach_campaigns").select("id").eq("status", "running");
  if (error) throw error;
  if (!running?.length) return { sent: 0, note: "No campaign is running." };
  const minutes = minutesLeft(now);
  if (!minutes) return { sent: 0, note: "Outside sending hours: weekdays, 9:00 AM to 4:00 PM Eastern, no federal holidays." };

  const settings = await getOutreachSettings(admin);
  const today = dateIn(now, OUTREACH_ZONE);
  const limit = dailyLimit(settings, settings.first_sent_on, today);
  const [y, m, d] = today.split("-").map(Number);
  const midnight = zonedToUtc(y, m, d, 0, 0, OUTREACH_ZONE) ?? new Date(now.getTime() - DAY);
  const { count, error: countError } = await admin.from("outreach_messages").select("id", { count: "exact", head: true }).gte("attempted_at", midnight.toISOString()).in("status", ["sent", "sending"]);
  if (countError) throw countError;
  const sentToday = count ?? 0;
  if (sentToday >= limit) return { sent: 0, note: `Today's limit of ${limit} is reached.` };
  if (settings.next_send_at && Date.parse(settings.next_send_at) > now.getTime()) return { sent: 0, note: "Waiting for the next send." };

  // Take the turn first: a second run at the same moment finds it taken.
  const next = new Date(now.getTime() + nextGap(minutes, limit - sentToday, random()) * 60_000).toISOString();
  let turn = admin.from("outreach_settings").update({ next_send_at: next, ...(settings.first_sent_on ? {} : { first_sent_on: today }) }).eq("id", 1);
  turn = settings.next_send_at ? turn.eq("next_send_at", settings.next_send_at) : turn.is("next_send_at", null);
  const { data: mine, error: turnError } = await turn.select("id");
  if (turnError) throw turnError;
  if (!mine?.length) return { sent: 0, note: "Another run has this turn." };

  // Later emails of a sequence first: someone already written to is not left waiting behind new names.
  const { data: due, error: dueError } = await admin.from("outreach_enrollments").select("*").in("campaign_id", running.map((c) => c.id as string)).eq("status", "active").lte("next_at", now.toISOString()).order("next_step", { ascending: false }).order("next_at", { ascending: true }).limit(100);
  if (dueError) throw dueError;
  for (const e of (due ?? []) as Enrollment[]) if (await sendStep(admin, provider, e, now)) return { sent: 1, note: `Sent ${sentToday + 1} of ${limit} today.` };
  // Nobody was due: give the turn back, and don't start the weekly rise before anything was sent.
  await admin.from("outreach_settings").update({ next_send_at: settings.next_send_at, first_sent_on: settings.first_sent_on }).eq("id", 1);
  return { sent: 0, note: "Nobody is due an email." };
}

/** Why this person gets no more email, or null. Asked again right before each one: they may have become a lead since. */
async function noLonger(admin: SupabaseClient, p: Prospect): Promise<string | null> {
  if (isTestAddress(p.email)) return "A test address. Nothing is ever sent to it.";
  if (isDone(p)) return "They already answered or stopped.";
  const why = (await knownAddresses(admin, [p.email])).get(p.email);
  return why && why !== "prospect" ? REMOVED_LABELS[why] : null;
}

async function sendStep(admin: SupabaseClient, provider: OutreachProvider, e: Enrollment, now: Date): Promise<boolean> {
  const [{ data: person, error }, { data: allSteps, error: stepError }] = await Promise.all([
    admin.from("outreach_prospects").select("*").eq("id", e.prospect_id).maybeSingle(),
    admin.from("outreach_steps").select("*").eq("campaign_id", e.campaign_id).order("number", { ascending: true }),
  ]);
  if (error ?? stepError) throw error ?? stepError;
  const p = person as Prospect | null;
  const steps = (allSteps ?? []) as Step[];
  const step = steps.find((s) => s.number === e.next_step);
  if (!p || !step) {
    await finish(admin, e.id);
    return false;
  }
  const reason = await noLonger(admin, p);
  if (reason) {
    await stopSequence(admin, p.id, reason);
    return false;
  }

  const mail = buildEmail(step, p);
  const { data: before, error: beforeError } = await admin.from("outreach_messages").select("*").eq("enrollment_id", e.id).eq("step", step.number).maybeSingle();
  if (beforeError) throw beforeError;
  let message = before as Message | null;
  if (message?.status === "sent") {
    await advance(admin, e, steps, message.sent_at ?? now.toISOString());
    return false;
  }
  if (message) {
    if (message.status === "sending" && now.getTime() - Date.parse(message.attempted_at) < STUCK_MS) return false;
    if (message.attempts >= MAX_TRIES) {
      await stopSequence(admin, p.id, `An email couldn't be sent: ${message.error ?? "no reason given"}`);
      return false;
    }
    // The words of the first try, so the email service recognizes it as the same email.
    const { data: again, error: againError } = await admin.from("outreach_messages").update({ status: "sending", attempts: message.attempts + 1, attempted_at: now.toISOString() }).eq("id", message.id).eq("attempts", message.attempts).select("*");
    if (againError) throw againError;
    if (!again?.length) return false;
    message = again[0] as Message;
  } else {
    const { data: fresh, error: freshError } = await admin.from("outreach_messages").insert({ campaign_id: e.campaign_id, enrollment_id: e.id, prospect_id: p.id, step: step.number, subject: mail.subject, body: mail.text, status: "sending", attempts: 1, attempted_at: now.toISOString(), provider: provider.name }).select("*").single();
    if (freshError?.code === "23505") return false;
    if (freshError) throw freshError;
    message = fresh as Message;
  }

  let providerId: string;
  try {
    ({ id: providerId } = await provider.send({
      to: p.email,
      subject: message.subject,
      text: message.body,
      replyTo: (await adminContact(admin)).email,
      headers: { "List-Unsubscribe": `<${SITE_URL}/api/public/outreach/unsubscribe?token=${p.stop_token}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      idempotencyKey: `outreach-${message.id}`,
    }));
  } catch (err) {
    const problem = err instanceof Error ? err.message : String(err);
    console.error(`[outreach] email ${message.id} not sent (try ${message.attempts}): ${problem}`);
    await admin.from("outreach_messages").update({ status: "failed", error: problem.slice(0, 300) }).eq("id", message.id);
    await admin.from("outreach_enrollments").update({ next_at: new Date(now.getTime() + RETRY_MS).toISOString() }).eq("id", e.id);
    return false;
  }
  const { error: savedError } = await admin.from("outreach_messages").update({ status: "sent", provider_id: providerId, sent_at: now.toISOString(), error: null }).eq("id", message.id);
  if (savedError) throw savedError;
  await advance(admin, e, steps, now.toISOString());
  return true;
}

/** Sets up the next email, counted from the day of the first one, or ends the sequence. */
async function advance(admin: SupabaseClient, e: Enrollment, steps: Step[], sentAt: string): Promise<void> {
  const first = e.first_sent_at ?? sentAt;
  const next = steps.find((s) => s.number > e.next_step);
  if (!next) return finish(admin, e.id, first);
  const at = Math.max(Date.parse(first) + next.day_offset * DAY, Date.parse(sentAt) + DAY);
  const { error } = await admin.from("outreach_enrollments").update({ first_sent_at: first, next_step: next.number, next_at: new Date(at).toISOString() }).eq("id", e.id).eq("status", "active");
  if (error) throw error;
}
async function finish(admin: SupabaseClient, id: string, firstSentAt?: string): Promise<void> {
  const { error } = await admin.from("outreach_enrollments").update({ status: "finished", ...(firstSentAt ? { first_sent_at: firstSentAt } : {}) }).eq("id", id).eq("status", "active");
  if (error) throw error;
}
