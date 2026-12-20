// Server-only. The background job: reminders, follow-ups, missed calls and
// retries. Safe to run twice, or twice at once — every email is recorded
// under a unique key before it is sent (see email.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/modules/marketing/seo";
import { createAdminClient } from "@/shared/supabase/admin";
import { getUpcomingBooking, leadOf, manageUrl, type Booking } from "./booking";
import { deliverEmail, dropEmail, listOpenEmails, queueEmail } from "./email";
import { bookUrl, isStillWaiting, type Lead } from "./leads";
import { CALL_MINUTES, getAutomationSettings, type AutomationSettings } from "./settings";
import { callReminder, followUp, missedCall, staffCallSoon } from "./templates";
import { minutesOf, zonedParts, zonedToUtc } from "./time";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** An email more than a day late is skipped, so switching a sequence back on never sends a backlog. */
const GRACE = DAY;

type LiveMeeting = { id: string; scheduled_at: string | null; held_at: string | null; cancelled_at: string | null };

async function bookingsBetween(admin: SupabaseClient, from: Date, to: Date): Promise<{ booking: Booking; meeting: LiveMeeting }[]> {
  const { data, error } = await admin
    .from("call_bookings")
    .select("*, meetings!inner(id, scheduled_at, held_at, cancelled_at)")
    .eq("status", "booked")
    .gte("starts_at", from.toISOString())
    .lte("starts_at", to.toISOString())
    .order("starts_at", { ascending: true })
    .limit(500);
  if (error) throw error;
  return (data ?? []).map((row) => {
    const { meetings, ...booking } = row as Booking & { meetings: LiveMeeting };
    return { booking, meeting: meetings };
  });
}

async function queueReminders(admin: SupabaseClient, s: AutomationSettings, now: number): Promise<void> {
  if (!s.reminders_enabled) return;
  for (const { booking, meeting } of await bookingsBetween(admin, new Date(now), new Date(now + s.reminder_first_hours * HOUR))) {
    if (meeting.cancelled_at || meeting.held_at) continue;
    const start = Date.parse(booking.starts_at);
    const lead = await leadOf(admin, booking);
    if (!lead) continue;
    const second = now >= start - s.reminder_second_hours * HOUR;
    const hours = second ? s.reminder_second_hours : s.reminder_first_hours;
    // Someone who picked this time after the reminder was due just got the confirmation instead.
    if (Date.parse(booking.time_set_at) > start - hours * HOUR) continue;
    const common = { orgId: booking.org_id, leadId: lead.id, bookingId: booking.id, opportunityId: lead.opportunity_id, expiresAt: new Date(second ? start : start - s.reminder_second_hours * HOUR) };
    const which = second ? "second" : "first";
    await queueEmail(admin, {
      ...common,
      key: `reminder_${which}:${booking.id}:${start}`,
      kind: `reminder_${which}`,
      audience: "visitor",
      to: booking.visitor_email,
      stopToken: lead.stop_token,
      content: callReminder({ name: booking.visitor_name, startsAt: booking.starts_at, timeZone: booking.visitor_time_zone, phone: booking.visitor_phone, manageUrl: manageUrl(booking), hours }),
    });
    if (second) {
      await queueEmail(admin, {
        ...common,
        key: `staff_call_soon:${booking.id}:${start}`,
        kind: "staff_call_soon",
        audience: "staff",
        content: staffCallSoon({
          name: booking.visitor_name,
          company: lead.company_name,
          email: booking.visitor_email,
          phone: booking.visitor_phone,
          startsAt: booking.starts_at,
          timeZone: s.booking_time_zone,
          meetingUrl: `${SITE_URL}/meetings/${booking.meeting_id}`,
          hours,
        }),
      });
    }
  }
}

async function queueFollowUps(admin: SupabaseClient, s: AutomationSettings, now: number): Promise<void> {
  if (!s.followup_enabled) return;
  const steps = [s.followup_first_days, s.followup_second_days, s.followup_third_days];
  for (const [i, days] of steps.entries()) {
    const step = (i + 1) as 1 | 2 | 3;
    const { data, error } = await admin
      .from("leads")
      .select("*")
      .lte("created_at", new Date(now - days * DAY).toISOString())
      .gt("created_at", new Date(now - days * DAY - GRACE).toISOString())
      .limit(500);
    if (error) throw error;
    for (const lead of (data ?? []) as Lead[]) {
      if (!(await isStillWaiting(admin, lead))) continue;
      await queueEmail(admin, {
        key: `followup_${step}:${lead.id}`,
        kind: `followup_${step}`,
        audience: "visitor",
        to: lead.email,
        stopToken: lead.stop_token,
        orgId: lead.org_id,
        leadId: lead.id,
        opportunityId: lead.opportunity_id,
        content: followUp(step, { name: lead.full_name, company: lead.company_name, origin: lead.origin, bookUrl: bookUrl(lead) }),
        expiresAt: new Date(now + 12 * HOUR),
      });
    }
  }
}

async function wasMissed(admin: SupabaseClient, booking: Booking, meeting: LiveMeeting, lead: Lead): Promise<boolean> {
  if (meeting.held_at || meeting.cancelled_at) return false;
  if (lead.opportunity_id) {
    // Moving the deal on past the booked stage says the call happened (or no longer matters).
    const { data, error } = await admin.from("opportunities").select("stage").eq("id", lead.opportunity_id).maybeSingle();
    if (error) throw error;
    if (data && !["lead", "discovery_scheduled"].includes(data.stage as string)) return false;
  }
  return !(await getUpcomingBooking(admin, booking.visitor_email));
}

/** The morning after a call, in VERUS's own time zone. */
function morningAfter(startsAt: string, s: AutomationSettings): number {
  const p = zonedParts(new Date(startsAt), s.booking_time_zone);
  const next = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  const m = minutesOf(s.missed_send_time);
  const at = zonedToUtc(next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate(), Math.floor(m / 60), m % 60, s.booking_time_zone);
  return at ? at.getTime() : Date.parse(startsAt) + DAY;
}

async function queueMissedCalls(admin: SupabaseClient, s: AutomationSettings, now: number): Promise<void> {
  if (!s.missed_enabled) return;
  for (const { booking, meeting } of await bookingsBetween(admin, new Date(now - 3 * DAY), new Date(now - CALL_MINUTES * 60_000))) {
    const due = morningAfter(booking.starts_at, s);
    // Past that same day, "yesterday" would no longer be true.
    if (now < due || now >= due + 12 * HOUR) continue;
    const lead = await leadOf(admin, booking);
    if (!lead || !(await wasMissed(admin, booking, meeting, lead))) continue;
    await queueEmail(admin, {
      key: `missed_call:${booking.id}:${Date.parse(booking.starts_at)}`,
      kind: "missed_call",
      audience: "visitor",
      to: booking.visitor_email,
      stopToken: lead.stop_token,
      orgId: booking.org_id,
      leadId: lead.id,
      bookingId: booking.id,
      opportunityId: lead.opportunity_id,
      content: missedCall({ name: booking.visitor_name, bookUrl: bookUrl(lead) }),
      expiresAt: new Date(due + 12 * HOUR),
    });
  }
}

/** Sends everything recorded and unsent, rechecking first that each one still applies. */
async function deliverOpen(admin: SupabaseClient): Promise<number> {
  const open = await listOpenEmails(admin);
  for (const email of open) {
    if (email.kind.startsWith("followup_") && email.lead_id) {
      const { data } = await admin.from("leads").select("*").eq("id", email.lead_id).maybeSingle();
      if (!data || !(await isStillWaiting(admin, data as Lead))) {
        await dropEmail(admin, email.id, "No longer applies");
        continue;
      }
    }
    if ((email.kind.startsWith("reminder_") || email.kind === "staff_call_soon" || email.kind === "missed_call") && email.booking_id) {
      const { data } = await admin.from("call_bookings").select("status, time_set_at").eq("id", email.booking_id).maybeSingle();
      if (!data || data.status !== "booked" || Date.parse(data.time_set_at as string) > Date.parse(email.created_at)) {
        await dropEmail(admin, email.id, "The call was moved or cancelled");
        continue;
      }
    }
    await deliverEmail(admin, email.id);
  }
  return open.length;
}

let running: Promise<number> | null = null;

/** One pass. A second call while one is under way joins it instead of starting another. */
export function runAutomation(): Promise<number> {
  running ??= pass().finally(() => {
    running = null;
  });
  return running;
}

async function pass(): Promise<number> {
  const admin = createAdminClient();
  const settings = await getAutomationSettings(admin);
  const now = Date.now();
  // One sequence failing must not hold up the others.
  for (const [name, step] of [
    ["reminders", queueReminders],
    ["follow-ups", queueFollowUps],
    ["missed calls", queueMissedCalls],
  ] as const) {
    try {
      await step(admin, settings, now);
    } catch (err) {
      console.error(`[automation] ${name} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    }
  }
  return deliverOpen(admin);
}
