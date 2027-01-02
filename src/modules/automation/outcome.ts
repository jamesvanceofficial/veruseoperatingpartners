// Server-only. Whether a booked call happened. Only James's own answer
// (the buttons in his email, or the meeting page) can mark a no-show, and
// only a no-show emails the visitor. Silence counts as held.
import type { SupabaseClient } from "@supabase/supabase-js";
import { BEFORE_CALL_HELD } from "@/modules/opportunities/moves";
import { advanceDeal, transitionStage } from "@/modules/opportunities/stageTransition";
import { BookingError, getUpcomingBooking, leadOf, type Booking } from "./booking";
import { hasStopped, queueEmail } from "./email";
import { bookUrl, isToken } from "./leads";
import { getAutomationSettings, type AutomationSettings } from "./settings";
import { missedCall } from "./templates";
import { dateIn, minutesOf, zonedParts, zonedToUtc } from "./time";

export type Outcome = "held" | "no_show";
/** What happened with the visitor's missed-call email. */
export type MissedEmail = "now" | "later" | "already" | "off" | "stopped" | "rebooked" | "moved_on" | "none";
export type OutcomeResult = { outcome: Outcome; email: MissedEmail; emailId: string | null; visitor: string; already: boolean };

/** Missed-call emails go out from the time set in Settings (9:00) until 8:00 PM, VERUS time. */
const LAST_SEND_MINUTE = 20 * 60;

/** Now when inside sending hours, otherwise the next time they open. */
export function nextSendTime(now: Date, s: AutomationSettings): Date {
  const tz = s.booking_time_zone;
  const opens = minutesOf(s.missed_send_time);
  const p = zonedParts(now, tz);
  const minute = p.hour * 60 + p.minute;
  if (minute >= opens && minute < Math.max(LAST_SEND_MINUTE, opens + 60)) return now;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + (minute < opens ? 0 : 1)));
  return zonedToUtc(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), Math.floor(opens / 60), opens % 60, tz) ?? new Date(now.getTime() + 12 * 60 * 60_000);
}

/** Moving the deal past the booked stage says the call happened. */
export async function dealMovedOn(admin: SupabaseClient, opportunityId: string | null): Promise<boolean> {
  if (!opportunityId) return false;
  const { data, error } = await admin.from("opportunities").select("stage").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  return Boolean(data) && !BEFORE_CALL_HELD.includes(data!.stage as string);
}

/** Why a no-show's email must not go out, or null when it may. Checked when it is recorded and again when it is sent. */
export async function missedEmailBlocked(admin: SupabaseClient, booking: Booking, opportunityId: string | null): Promise<MissedEmail | null> {
  if (!(await getAutomationSettings(admin)).missed_enabled) return "off";
  if (await hasStopped(admin, booking.visitor_email)) return "stopped";
  if (await dealMovedOn(admin, opportunityId)) return "moved_on";
  if (await getUpcomingBooking(admin, booking.visitor_email, booking.lead_id)) return "rebooked";
  return null;
}

async function queueMissedCall(admin: SupabaseClient, booking: Booking): Promise<{ email: MissedEmail; emailId: string | null }> {
  const lead = await leadOf(admin, booking);
  if (!lead) return { email: "none", emailId: null };
  const blocked = await missedEmailBlocked(admin, booking, lead.opportunity_id);
  if (blocked) return { email: blocked, emailId: null };

  const settings = await getAutomationSettings(admin);
  const now = new Date();
  const sendAt = nextSendTime(now, settings);
  const later = sendAt.getTime() > now.getTime();
  const emailId = await queueEmail(admin, {
    key: `missed_call:${booking.id}:${Date.parse(booking.starts_at)}`,
    kind: "missed_call",
    audience: "visitor",
    to: booking.visitor_email,
    stopToken: lead.stop_token,
    orgId: booking.org_id,
    leadId: lead.id,
    bookingId: booking.id,
    opportunityId: lead.opportunity_id,
    content: missedCall({ name: booking.visitor_name, bookUrl: bookUrl(lead), day: callDay(booking.starts_at, sendAt, settings.booking_time_zone) }),
    notBefore: later ? sendAt : undefined,
    expiresAt: new Date(sendAt.getTime() + 4 * 60 * 60_000),
  });
  if (!emailId) return { email: "already", emailId: null };
  return { email: later ? "later" : "now", emailId: later ? null : emailId };
}

/** "yesterday", "today", or the date itself, as of the moment the email goes out. */
function callDay(startsAt: string, sendAt: Date, timeZone: string): string {
  const call = dateIn(new Date(startsAt), timeZone);
  const days = Math.round((Date.parse(dateIn(sendAt, timeZone)) - Date.parse(call)) / 86_400_000);
  if (days === 0) return "today";
  if (days === 1) return "yesterday";
  return `on ${new Intl.DateTimeFormat("en-US", { timeZone, weekday: "long", month: "long", day: "numeric" }).format(new Date(startsAt))}`;
}

async function bookingOfMeeting(admin: SupabaseClient, meetingId: string): Promise<Booking | null> {
  const { data, error } = await admin.from("call_bookings").select("*").eq("meeting_id", meetingId).maybeSingle();
  if (error) throw error;
  return (data as Booking) ?? null;
}

/** Moves the call's deal to Call held, once per booked time: moving the deal back by hand afterwards sticks. */
export async function countHeld(admin: SupabaseClient, booking: Pick<Booking, "id" | "lead_id">, changedBy: string | null = null): Promise<void> {
  const { data: claimed, error } = await admin.from("call_bookings").update({ counted_held_at: new Date().toISOString() }).eq("id", booking.id).is("counted_held_at", null).select("lead_id");
  if (error) throw error;
  if (!claimed?.length || !booking.lead_id) return;
  const { data: lead, error: leadError } = await admin.from("leads").select("opportunity_id").eq("id", booking.lead_id).maybeSingle();
  if (leadError) throw leadError;
  try {
    await advanceDeal(admin, (lead?.opportunity_id as string) ?? null, "call_held", changedBy);
  } catch (err) {
    // Not moved, so the next pass must try again.
    await admin.from("call_bookings").update({ counted_held_at: null }).eq("id", booking.id);
    throw err;
  }
}

/** "It was a no-show after all": the one step back, and only for a deal this same call had moved to Call held. */
async function uncountHeld(admin: SupabaseClient, booking: Booking, changedBy: string | null): Promise<void> {
  const { data: undone, error } = await admin.from("call_bookings").update({ counted_held_at: null }).eq("id", booking.id).not("counted_held_at", "is", null).select("lead_id");
  if (error) throw error;
  if (!undone?.length) return;
  const lead = await leadOf(admin, booking);
  if (!lead?.opportunity_id) return;
  const { data: deal, error: dealError } = await admin.from("opportunities").select("stage").eq("id", lead.opportunity_id).maybeSingle();
  if (dealError) throw dealError;
  if (deal?.stage === "call_held") await transitionStage(admin, lead.opportunity_id, "call_held", "call_booked", changedBy, { reason: "the call was marked a no-show" });
}

/** Records the outcome on the meeting and, for a no-show, the visitor's email. The caller delivers `emailId`. */
export async function recordOutcome(admin: SupabaseClient, meetingId: string, outcome: Outcome, changedBy: string | null = null): Promise<OutcomeResult> {
  const booking = await bookingOfMeeting(admin, meetingId);
  if (outcome === "no_show") {
    if (!booking) throw new BookingError("Only a call booked online can be marked as a no-show.", 409);
    if (Date.parse(booking.starts_at) > Date.now()) throw new BookingError("This call hasn't started yet.", 409);
  }
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("meetings")
    .update(outcome === "held" ? { held_at: now, missed_at: null } : { held_at: null, missed_at: now })
    .eq("id", meetingId)
    .is("cancelled_at", null)
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new BookingError("This call was cancelled or deleted.", 409);

  const visitor = booking?.visitor_name ?? "";
  if (outcome === "held") {
    // A no-show corrected before its email went out: take the waiting email back.
    if (booking) {
      const { error: dropError } = await admin.from("automated_emails").delete().eq("booking_id", booking.id).eq("kind", "missed_call").eq("status", "queued");
      if (dropError) throw dropError;
      await countHeld(admin, booking, changedBy);
    } else {
      const { data: meeting } = await admin.from("meetings").select("opportunity_id, meeting_type").eq("id", meetingId).maybeSingle();
      if (meeting?.meeting_type === "discovery_call") await advanceDeal(admin, meeting.opportunity_id as string | null, "call_held", changedBy);
    }
    return { outcome, email: "none", emailId: null, visitor, already: false };
  }
  await uncountHeld(admin, booking!, changedBy);
  return { outcome, ...(await queueMissedCall(admin, booking!)), visitor, already: false };
}

/** A button in James's email. The first answer counts; after that both buttons only show what was recorded. */
export async function answerByToken(admin: SupabaseClient, token: string, outcome: Outcome): Promise<OutcomeResult | null> {
  if (!isToken(token)) return null;
  const { data, error } = await admin.from("call_bookings").select("*").eq("answer_token", token).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const booking = data as Booking;
  const { data: meeting, error: meetingError } = await admin.from("meetings").select("held_at, missed_at, cancelled_at").eq("id", booking.meeting_id).single();
  if (meetingError) throw meetingError;
  if (meeting.cancelled_at) throw new BookingError("This call was cancelled.", 409);

  const recorded: Outcome | null = meeting.held_at ? "held" : meeting.missed_at ? "no_show" : null;
  if (recorded) return { outcome: recorded, email: "none", emailId: null, visitor: booking.visitor_name, already: true };

  const { data: claimed, error: claimError } = await admin.from("call_bookings").update({ answer_used_at: new Date().toISOString() }).eq("id", booking.id).eq("answer_token", token).is("answer_used_at", null).select("id");
  if (claimError) throw claimError;
  if (!claimed?.length) return { outcome, email: "none", emailId: null, visitor: booking.visitor_name, already: true };
  try {
    return await recordOutcome(admin, booking.meeting_id, outcome);
  } catch (err) {
    // Nothing was recorded, so the button must still work.
    await admin.from("call_bookings").update({ answer_used_at: null }).eq("id", booking.id);
    throw err;
  }
}
