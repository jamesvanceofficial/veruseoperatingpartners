// Server-only. Booking, moving and cancelling a call.
import { formatPhone } from "@/shared/phone";
import type { SupabaseClient } from "@supabase/supabase-js";
import { submitContactInquiry } from "@/modules/marketing/data";
import { phoneKey } from "@/modules/qualify/rules";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { createMeeting } from "@/modules/meetings/data";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { advanceDealQuietly } from "@/modules/opportunities/stageTransition";
import { optInQuietly, touchOf, type ProspectRef } from "@/modules/outreach/state";
import { listDaysOff } from "./daysOff";
import { adminContact, newToken, normalizeEmail, queueEmail, senderAddress } from "./email";
import { buildInvite } from "./ics";
import { bookUrl, captureLead, getLatestLeadByEmail, getLeadByToken, getLeadPhone, isToken, type Lead } from "./leads";
import { BOOKING_WINDOW_DAYS, CALL_MINUTES, getAutomationSettings, type AutomationSettings } from "./settings";
import { openSlots, type Busy } from "./slots";
import { callCancelled, callConfirmed, staffCallNotice } from "./templates";

const MINUTE = 60_000;
/** A COMPASS meeting has no set length unless it was booked online; treat it as an hour so a call is never offered on top of it. */
const DEFAULT_MEETING_MINUTES = 60;
const EXCLUSION_VIOLATION = "23P01";

export type Booking = {
  id: string;
  meeting_id: string;
  org_id: string;
  lead_id: string | null;
  status: "booked" | "cancelled";
  starts_at: string;
  ends_at: string;
  visitor_name: string;
  visitor_email: string;
  visitor_phone: string | null;
  visitor_time_zone: string;
  manage_token: string;
  /** Good for one answer to "did the call happen?", for this time only. */
  answer_token: string | null;
  invite_sequence: number;
  time_set_at: string;
  /** When this call moved its deal to Call held, so it does that once. */
  counted_held_at: string | null;
  created_at: string;
};

/** A problem to show the visitor as is. */
export class BookingError extends Error {
  readonly status: number;
  readonly extra: Record<string, unknown>;
  constructor(message: string, status: number, extra: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const TAKEN = "That time was just taken. Please pick another one.";
export const manageUrl = (b: Pick<Booking, "manage_token">) => `${SITE_URL}/call/${b.manage_token}`;

/** Open times for the next 14 days. Pass a booking to leave its own time out of the conflict check while it is being moved. */
export async function getOpenSlots(admin: SupabaseClient, settings: AutomationSettings, moving?: Booking): Promise<string[]> {
  const now = new Date();
  const from = new Date(now.getTime() - 24 * 60 * MINUTE).toISOString();
  const to = new Date(now.getTime() + (BOOKING_WINDOW_DAYS + 1) * 24 * 60 * MINUTE).toISOString();
  const [daysOff, meetings, bookings] = await Promise.all([
    listDaysOff(admin, from.slice(0, 10)),
    admin.from("meetings").select("id, scheduled_at, duration_minutes").is("cancelled_at", null).gte("scheduled_at", from).lte("scheduled_at", to),
    admin.from("call_bookings").select("id, starts_at, ends_at").eq("status", "booked").gte("starts_at", from).lte("starts_at", to),
  ]);
  if (meetings.error) throw meetings.error;
  if (bookings.error) throw bookings.error;
  const busy: Busy[] = [
    ...(meetings.data ?? [])
      .filter((m) => m.id !== moving?.meeting_id)
      .map((m) => {
        const start = Date.parse(m.scheduled_at as string);
        return { start, end: start + ((m.duration_minutes as number | null) ?? DEFAULT_MEETING_MINUTES) * MINUTE };
      }),
    ...(bookings.data ?? []).filter((b) => b.id !== moving?.id).map((b) => ({ start: Date.parse(b.starts_at as string), end: Date.parse(b.ends_at as string) })),
  ];
  return openSlots(settings, busy, now, daysOff);
}

const times = (startsAt: string, gapMinutes: number) => {
  const end = Date.parse(startsAt) + CALL_MINUTES * MINUTE;
  return { starts_at: startsAt, ends_at: new Date(end).toISOString(), blocked_until: new Date(end + gapMinutes * MINUTE).toISOString() };
};

export async function getBookingByToken(admin: SupabaseClient, token: string): Promise<Booking | null> {
  if (!isToken(token)) return null;
  const { data, error } = await admin.from("call_bookings").select("*").eq("manage_token", token).maybeSingle();
  if (error) throw error;
  return (data as Booking) ?? null;
}

/** The call this address already has coming up, if any. */
export async function getUpcomingBooking(admin: SupabaseClient, email: string, /** Somebody without an address is known by their lead. */ leadId: string | null = null): Promise<Booking | null> {
  if (!email && !leadId) return null;
  const { data, error } = await admin
    .from("call_bookings")
    .select("*")
    .eq(email ? "visitor_email" : "lead_id", email ? normalizeEmail(email) : leadId!)
    .eq("status", "booked")
    .gt("starts_at", new Date().toISOString())
    .order("starts_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return (data as Booking) ?? null;
}

export type BookInput = {
  startsAt: string;
  timeZone: string;
  token: string | null;
  fullName: string;
  companyName: string;
  email: string;
  phone: string;
  visitId: unknown;
  page: unknown;
  /** Stage 64: they came through an outreach email's private link. */
  ref?: ProspectRef | null;
  byStaff?: boolean;
};

/** Books a call. Returns the booking and the emails to deliver once the visitor has their answer. */
export async function bookCall(admin: SupabaseClient, input: BookInput): Promise<{ booking: Booking; emails: string[] }> {
  const settings = await getAutomationSettings(admin);
  if (!(await getOpenSlots(admin, settings)).includes(input.startsAt)) throw new BookingError(TAKEN, 409, { taken: true });

  let lead: Lead | null;
  if (input.token) {
    lead = await getLeadByToken(admin, input.token);
    if (!lead) throw new BookingError("This booking link isn't valid. Please book from the Book a call page.", 404);
  } else {
    lead = await getLatestLeadByEmail(admin, input.email);
  }

  const existing = await getUpcomingBooking(admin, lead?.email ?? input.email, lead?.id);
  if (existing) {
    // Only someone holding their own private link is shown the way to change it.
    throw new BookingError(
      input.token ? "You already have a call booked." : "There is already a call booked with this email. To change it, use the link in your confirmation email.",
      409,
      input.token ? { manage: existing.manage_token } : {}
    );
  }

  if (!lead) {
    const { organizationId } = await submitContactInquiry(admin, {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      companyName: input.companyName,
      revenueRange: "",
      employeeCount: null,
      biggestProblem: "",
      whatTheyWantBuilt: "",
      timeline: "",
      ...(input.ref ? { source: "outreach" } : {}),
    });
    lead = await captureLead(admin, { orgId: organizationId, origin: "booking", fullName: input.fullName, email: input.email, companyName: input.companyName, phone: input.phone, visitId: input.visitId, page: input.page, touch: input.ref ? touchOf(input.ref) : undefined, listId: input.ref?.listId });
  }

  await optInQuietly(admin, input.ref ?? null, lead);

  const storedPhone = await getLeadPhone(admin, lead);
  const phone = input.phone || storedPhone;
  if (!storedPhone && phone && lead.contact_id) {
    await admin.from("contacts").update({ phone }).eq("id", lead.contact_id).is("phone", null);
    await admin.from("leads").update({ phone_key: phoneKey(phone) }).eq("id", lead.id).is("phone_key", null);
  }

  const staff = await adminContact(admin);
  const meetingId = await createMeeting(
    admin,
    {
      orgId: lead.org_id,
      opportunityId: lead.opportunity_id,
      buildPackageId: null,
      projectId: null,
      title: `Discovery Call: ${lead.company_name}`,
      meetingType: "discovery_call",
      scheduledAt: input.startsAt,
      agenda: `${input.byStaff ? `Booked on the phone with ${lead.full_name}.` : `Booked online by ${lead.full_name}.`}\nPhone: ${phone ? formatPhone(phone) : "not given"}\nEmail: ${lead.email || "not given"}`,
      notes: null,
      decisions: null,
      followUpDate: null,
      attendees: [...(lead.contact_id ? [{ kind: "contact" as const, value: lead.contact_id }] : []), ...(staff.id ? [{ kind: "staff" as const, value: staff.id }] : [])],
    },
    null
  );

  const { data, error } = await admin
    .from("call_bookings")
    .insert({
      meeting_id: meetingId,
      org_id: lead.org_id,
      lead_id: lead.id,
      ...times(input.startsAt, settings.booking_gap_minutes),
      visitor_name: lead.full_name,
      visitor_email: lead.email,
      visitor_phone: phone,
      visitor_time_zone: input.timeZone,
      manage_token: newToken(),
      answer_token: newToken(),
    })
    .select("*")
    .single();
  if (error) {
    await admin.from("meetings").delete().eq("id", meetingId);
    // The database, not the list we read a moment ago, has the last word on who got the time.
    if (error.code === EXCLUSION_VIOLATION) throw new BookingError(TAKEN, 409, { taken: true });
    throw error;
  }
  const booking = data as Booking;
  const { error: lengthError } = await admin.from("meetings").update({ duration_minutes: CALL_MINUTES }).eq("id", meetingId);
  if (lengthError) console.error("[automation] call length not saved:", lengthError.message);

  await advanceDealQuietly(admin, lead.opportunity_id, "call_booked");

  await reconcileFunnel(admin);
  return { booking, emails: await queueCallEmails(admin, "booked", booking, lead, settings) };
}

export async function rescheduleCall(admin: SupabaseClient, booking: Booking, startsAt: string, timeZone: string): Promise<{ booking: Booking; emails: string[] }> {
  assertUpcoming(booking);
  const settings = await getAutomationSettings(admin);
  if (!(await getOpenSlots(admin, settings, booking)).includes(startsAt)) throw new BookingError(TAKEN, 409, { taken: true });
  const { data, error } = await admin
    .from("call_bookings")
    .update({ ...times(startsAt, settings.booking_gap_minutes), visitor_time_zone: timeZone, invite_sequence: booking.invite_sequence + 1, time_set_at: new Date().toISOString(), answer_token: newToken(), answer_used_at: null, counted_held_at: null })
    .eq("id", booking.id)
    .eq("status", "booked")
    .eq("invite_sequence", booking.invite_sequence)
    .select("*")
    .maybeSingle();
  if (error) {
    if (error.code === EXCLUSION_VIOLATION) throw new BookingError(TAKEN, 409, { taken: true });
    throw error;
  }
  if (!data) throw new BookingError("This call was just changed. Reload the page to see it.", 409);
  const { error: meetingError } = await admin.from("meetings").update({ scheduled_at: startsAt, held_at: null, missed_at: null }).eq("id", booking.meeting_id);
  if (meetingError) throw meetingError;
  const moved = data as Booking;
  return { booking: moved, emails: await queueCallEmails(admin, "moved", moved, await leadOf(admin, moved), settings) };
}

export async function cancelCall(admin: SupabaseClient, booking: Booking): Promise<{ emails: string[] }> {
  assertUpcoming(booking);
  const now = new Date().toISOString();
  const { data, error } = await admin
    .from("call_bookings")
    .update({ status: "cancelled", cancelled_at: now, invite_sequence: booking.invite_sequence + 1 })
    .eq("id", booking.id)
    .eq("status", "booked")
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) return { emails: [] };
  const { error: meetingError } = await admin.from("meetings").update({ cancelled_at: now }).eq("id", booking.meeting_id);
  if (meetingError) throw meetingError;
  const cancelled = data as Booking;
  return { emails: await queueCallEmails(admin, "cancelled", cancelled, await leadOf(admin, cancelled), await getAutomationSettings(admin)) };
}

function assertUpcoming(b: Booking): void {
  if (b.status !== "booked") throw new BookingError("This call is already cancelled.", 409);
  if (Date.parse(b.starts_at) <= Date.now()) throw new BookingError("This call's time has passed.", 409);
}

export async function leadOf(admin: SupabaseClient, booking: Booking): Promise<Lead | null> {
  if (!booking.lead_id) return null;
  const { data, error } = await admin.from("leads").select("*").eq("id", booking.lead_id).maybeSingle();
  if (error) throw error;
  return (data as Lead) ?? null;
}

/** When staff change the time on the meeting itself, the booking (and so the reminders and the freed slot) follows it. */
export async function syncBookingWithMeeting(admin: SupabaseClient, meetingId: string, scheduledAt: string | null): Promise<void> {
  const { data } = await admin.from("call_bookings").select("*").eq("meeting_id", meetingId).eq("status", "booked").maybeSingle();
  const booking = data as Booking | null;
  if (!booking || !scheduledAt || Date.parse(booking.starts_at) === Date.parse(scheduledAt)) return;
  const settings = await getAutomationSettings(admin);
  const { error } = await admin
    .from("call_bookings")
    .update({ ...times(new Date(scheduledAt).toISOString(), settings.booking_gap_minutes), invite_sequence: booking.invite_sequence + 1, time_set_at: new Date().toISOString(), answer_token: newToken(), answer_used_at: null, counted_held_at: null })
    .eq("id", booking.id);
  if (error) console.error("[automation] booking did not follow its meeting's new time:", error.message);
  // A new time is a new call: whatever was recorded about the old one no longer applies.
  await admin.from("meetings").update({ held_at: null, missed_at: null }).eq("id", meetingId);
}

/** The confirmation to the visitor and the one to James, each with the calendar invite. */
async function queueCallEmails(admin: SupabaseClient, what: "booked" | "moved" | "cancelled", booking: Booking, lead: Lead | null, settings: AutomationSettings): Promise<string[]> {
  if (!lead) return [];
  const staff = await adminContact(admin);
  const from = senderAddress();
  const ids: (string | null)[] = [];
  const common = {
    orgId: booking.org_id,
    leadId: lead.id,
    bookingId: booking.id,
    opportunityId: lead.opportunity_id,
    expiresAt: new Date(Math.min(Date.parse(booking.starts_at), Date.now() + 24 * 60 * MINUTE)),
  };
  const visitorCall = { name: booking.visitor_name, startsAt: booking.starts_at, timeZone: booking.visitor_time_zone, phone: booking.visitor_phone, manageUrl: manageUrl(booking) };
  const method = what === "cancelled" ? ("CANCEL" as const) : ("REQUEST" as const);
  const invite = (title: string, description: string, organizer: string, attendee: { name: string; email: string }) => ({
    method,
    ics: buildInvite({
      uid: `${booking.id}@verusoperatingpartners.com`,
      sequence: booking.invite_sequence,
      startsAt: booking.starts_at,
      title,
      description,
      organizer: { name: "VERUS Operating Partners", email: organizer },
      attendee,
      cancelled: what === "cancelled",
    }),
  });

  try {
    ids.push(
      await queueEmail(admin, {
        ...common,
        key: `call_${what}:${booking.id}:${booking.invite_sequence}`,
        kind: `call_${what}`,
        audience: "visitor",
        to: booking.visitor_email,
        stopToken: lead.stop_token,
        content: what === "cancelled" ? callCancelled({ ...visitorCall, bookUrl: bookUrl(lead) }) : callConfirmed({ ...visitorCall, moved: what === "moved" }),
        ...(staff.email
          ? {
              invite: invite(
                "Call with VERUS Operating Partners",
                `${booking.visitor_phone ? `James will call ${booking.visitor_phone}.` : "James will call you."}\nReschedule or cancel: ${manageUrl(booking)}`,
                staff.email,
                { name: booking.visitor_name, email: booking.visitor_email }
              ),
            }
          : {}),
      })
    );
    const meetingUrl = `${SITE_URL}/meetings/${booking.meeting_id}`;
    ids.push(
      await queueEmail(admin, {
        ...common,
        key: `staff_call_${what}:${booking.id}:${booking.invite_sequence}`,
        kind: `staff_call_${what}`,
        audience: "staff",
        content: staffCallNotice(what, {
          name: booking.visitor_name,
          company: lead.company_name,
          email: booking.visitor_email || "Not given",
          phone: booking.visitor_phone,
          startsAt: booking.starts_at,
          timeZone: settings.booking_time_zone,
          meetingUrl,
        }),
        ...(staff.email && from
          ? {
              invite: invite(`Call: ${booking.visitor_name}, ${lead.company_name}`, `Phone: ${booking.visitor_phone ?? "not given"}\nEmail: ${booking.visitor_email || "not given"}\n${meetingUrl}`, from, {
                name: "James Vance",
                email: staff.email,
              }),
            }
          : {}),
      })
    );
  } catch (err) {
    // The call itself is saved; a problem recording an email must not undo it.
    console.error("[automation] call emails not recorded:", err instanceof Error ? err.message : err);
  }
  return ids.filter((id): id is string => id !== null);
}
