// Server-only. Booking a call for a lead by staff: the same checks and the same invite wherever it is done.
import type { SupabaseClient } from "@supabase/supabase-js";
import { StaffError } from "@/modules/assistant/staff";
import { getLead } from "@/modules/assistant/store";
import { isTurnedAway } from "@/modules/opportunities/disqualify";
import { bookCall, BookingError } from "./booking";
import { needsReview, type Lead } from "./leads";
import { getAutomationSettings } from "./settings";
import { isTimeZone } from "./time";

/** The lead, or a sentence about why no call can be booked for them. */
export async function bookable(admin: SupabaseClient, leadId: string | null, /** Said yes on the phone, so they can do without the invite. */ noInvite = false): Promise<Lead> {
  const lead = leadId ? await getLead(admin, leadId) : null;
  if (!lead) throw new StaffError("That lead is no longer there. Reload the page.");
  if (needsReview(lead)) throw new StaffError("Approve them first. Nothing is sent to someone who waits for your review.");
  if (await isTurnedAway(admin, lead)) throw new StaffError("They are marked as not a fit. Bring them back first.");
  if (!lead.email && !noInvite) throw new StaffError("There is no email address for the invite. Add one under About this business, or schedule the call by hand.");
  return lead;
}

/** Books it, makes the meeting, moves them to Call booked and queues the invite. `emails` are for the caller to deliver after answering. */
export async function bookForLead(admin: SupabaseClient, lead: Lead, startsAt: string): Promise<{ startsAt: string; meetingId: string | null; emails: string[] }> {
  const settings = await getAutomationSettings(admin);
  try {
    const { booking, emails } = await bookCall(admin, {
      startsAt, timeZone: isTimeZone(lead.time_zone) ? lead.time_zone : settings.booking_time_zone, token: lead.booking_token,
      fullName: lead.full_name, companyName: lead.company_name, email: lead.email, phone: "", visitId: lead.visit_id, page: null,
    });
    return { startsAt: booking.starts_at, meetingId: booking.meeting_id, emails };
  } catch (err) {
    if (err instanceof BookingError) throw new StaffError(/already have a call/.test(err.message) ? "They already have a call booked. Open it under Calls to move it." : err.message);
    throw err;
  }
}
