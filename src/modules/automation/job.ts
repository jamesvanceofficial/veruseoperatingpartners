// Server-only. The background job: reminders, follow-ups, "did the call
// happen?" and retries. Safe to run twice, or twice at once — every email is recorded
// under a unique key before it is sent (see email.ts).
import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { finishOpenAnswers, queueProposalReminders, reminderStillApplies } from "@/modules/proposals/afterAnswer";
import { paymentReminderStillApplies, queuePaymentReminders } from "@/modules/proposals/schedule";
import { isTurnedAway, sortLeftovers } from "@/modules/opportunities/disqualify";
import { createAdminClient } from "@/shared/supabase/admin";
import { leadOf, manageUrl, type Booking } from "./booking";
import { deliverEmail, dropEmail, listOpenEmails, queueEmail } from "./email";
import { bookUrl, isStillWaiting, type Lead } from "./leads";
import { countHeld, dealMovedOn, missedEmailBlocked } from "./outcome";
import { getAutomationSettings, type AutomationSettings } from "./settings";
import { callReminder, followUp, staffCallQuestion, staffCallSoon } from "./templates";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
/** An email more than a day late is skipped, so switching a sequence back on never sends a backlog. */
const GRACE = DAY;
const QUESTION_DELAY = 15 * 60_000;

type LiveMeeting = { id: string; scheduled_at: string | null; held_at: string | null; missed_at: string | null; cancelled_at: string | null };

async function bookingsBetween(admin: SupabaseClient, from: Date, to: Date): Promise<{ booking: Booking; meeting: LiveMeeting }[]> {
  const { data, error } = await admin
    .from("call_bookings")
    .select("*, meetings!inner(id, scheduled_at, held_at, missed_at, cancelled_at)")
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
    // A disqualified lead gets no reminders; the owner still hears that a call is coming up.
    if (!(await isTurnedAway(admin, lead))) await queueEmail(admin, {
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
    const [due, tooLate] = [now - days * DAY, now - days * DAY - GRACE].map((t) => `"${new Date(t).toISOString()}"`);
    // The same day count as followUpStart() in leads.ts.
    const { data, error } = await admin
      .from("leads")
      .select("*")
      .or(`and(requalified_at.is.null,created_at.lte.${due},created_at.gt.${tooLate}),and(requalified_at.lte.${due},requalified_at.gt.${tooLate})`)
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

/** Fifteen minutes after a call ends, ask James whether it happened. Nothing goes to the visitor unless he says it didn't. */
async function queueOutcomeQuestions(admin: SupabaseClient, s: AutomationSettings, now: number): Promise<void> {
  for (const { booking, meeting } of await bookingsBetween(admin, new Date(now - 2 * DAY), new Date(now))) {
    const due = Date.parse(booking.ends_at) + QUESTION_DELAY;
    if (now < due || now >= due + GRACE || !booking.answer_token) continue;
    const lead = await leadOf(admin, booking);
    if (!lead || meeting.cancelled_at || meeting.held_at || meeting.missed_at || (await dealMovedOn(admin, lead.opportunity_id))) continue;
    await queueEmail(admin, {
      key: `staff_call_outcome:${booking.id}:${Date.parse(booking.starts_at)}`,
      kind: "staff_call_outcome",
      audience: "staff",
      orgId: booking.org_id,
      leadId: lead.id,
      bookingId: booking.id,
      opportunityId: lead.opportunity_id,
      content: staffCallQuestion({
        name: booking.visitor_name,
        company: lead.company_name,
        email: booking.visitor_email,
        phone: booking.visitor_phone,
        startsAt: booking.starts_at,
        timeZone: s.booking_time_zone,
        meetingUrl: `${SITE_URL}/meetings/${booking.meeting_id}`,
        answerUrl: `${SITE_URL}/answer/${booking.answer_token}`,
      }),
      expiresAt: new Date(due + GRACE),
    });
  }
}

/** A call nobody has answered for counts as held a day after it ends, and its deal moves to Call held. Marked calls were moved when they were marked. */
async function countSilentCalls(admin: SupabaseClient, _s: AutomationSettings, now: number): Promise<void> {
  for (const { booking, meeting } of await bookingsBetween(admin, new Date(now - 14 * DAY), new Date(now - DAY))) {
    if (booking.counted_held_at || meeting.cancelled_at || meeting.missed_at || now < Date.parse(booking.ends_at) + DAY) continue;
    await countHeld(admin, booking);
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
    // Stage 67 — the assistant's own follow-ups and the unfinished-assessment emails end the same way. Its replies don't: they answer someone.
    if ((email.kind.startsWith("pickup_") || email.kind === "assistant_followup") && email.lead_id) {
      const { data } = await admin.from("leads").select("*").eq("id", email.lead_id).maybeSingle();
      const draftId = email.kind.startsWith("pickup_") ? email.dedupe_key.split(":")[1] : null;
      const { data: draft } = draftId ? await admin.from("assessment_drafts").select("finished_at").eq("id", draftId).maybeSingle() : { data: null };
      if (!data || (draftId && (!draft || draft.finished_at)) || !(await isStillWaiting(admin, data as Lead))) {
        await dropEmail(admin, email.id, "No longer applies");
        continue;
      }
    }
    if ((email.kind.startsWith("proposal_reminder_") || email.kind === "staff_proposal_unsigned" || email.kind === "proposal_sent") && !(await reminderStillApplies(admin, email.dedupe_key))) {
      await dropEmail(admin, email.id, "No longer applies");
      continue;
    }
    if ((email.kind.startsWith("payment_reminder_") || email.kind === "staff_payment_overdue") && !(await paymentReminderStillApplies(admin, email.dedupe_key))) {
      await dropEmail(admin, email.id, "No longer applies");
      continue;
    }
    if ((email.kind.startsWith("reminder_") || email.kind === "staff_call_soon" || email.kind === "staff_call_outcome" || email.kind === "missed_call") && email.booking_id) {
      const { data } = await admin.from("call_bookings").select("*, meetings!inner(id, scheduled_at, held_at, missed_at, cancelled_at)").eq("id", email.booking_id).maybeSingle();
      if (!data || data.status !== "booked" || Date.parse(data.time_set_at as string) > Date.parse(email.created_at)) {
        await dropEmail(admin, email.id, "The call was moved or cancelled");
        continue;
      }
      const { meetings: meeting, ...booking } = data as Booking & { meetings: LiveMeeting };
      if (email.kind === "staff_call_outcome" && (meeting.held_at || meeting.missed_at)) {
        await dropEmail(admin, email.id, "Already answered");
        continue;
      }
      if (email.kind === "missed_call") {
        const lead = await leadOf(admin, booking);
        if (!meeting.missed_at || (await missedEmailBlocked(admin, booking, lead?.opportunity_id ?? null))) {
          await dropEmail(admin, email.id, "No longer applies");
          continue;
        }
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
    ["lead sorting", (db: SupabaseClient, _s: AutomationSettings, at: number) => sortLeftovers(db, at)],
    ["reminders", queueReminders],
    ["follow-ups", queueFollowUps],
    ["call questions", queueOutcomeQuestions],
    ["held calls", countSilentCalls],
    ["proposal answers", finishOpenAnswers],
    ["proposal reminders", queueProposalReminders],
    ["payment reminders", queuePaymentReminders],
  ] as const) {
    try {
      await step(admin, settings, now);
    } catch (err) {
      console.error(`[automation] ${name} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    }
  }
  // Stage 54 — calls held, proposals and new clients reach the marketing funnel from here.
  await reconcileFunnel(admin);
  return deliverOpen(admin);
}
