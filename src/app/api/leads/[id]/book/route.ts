import { after } from "next/server";
import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { getLead } from "@/modules/assistant/store";
import { bookCall, BookingError, getOpenSlots } from "@/modules/automation/booking";
import { deliverEmail } from "@/modules/automation/email";
import { isUuid, needsReview } from "@/modules/automation/leads";
import { getAutomationSettings } from "@/modules/automation/settings";
import { isTimeZone } from "@/modules/automation/time";
import { isTurnedAway } from "@/modules/opportunities/disqualify";

/** Stage 70 — "Book the call for them": without a time it lists the open ones, with a time it books it. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(request, "staff", "a booking by staff", async ({ admin, body }) => {
    const lead = isUuid(id) ? await getLead(admin, id) : null;
    if (!lead) throw new StaffError("That lead is no longer there. Reload the page.");
    if (needsReview(lead)) throw new StaffError("Approve them first. Nothing is sent to someone who waits for your review.");
    if (await isTurnedAway(admin, lead)) throw new StaffError("They are marked as not a fit. Bring them back first.");
    if (!lead.email) throw new StaffError("There is no email address for the invite. Add one under About this business, or schedule the call by hand.");
    const settings = await getAutomationSettings(admin);
    const at = typeof body.startsAt === "string" ? Date.parse(body.startsAt) : NaN;
    if (Number.isNaN(at)) return { slots: await getOpenSlots(admin, settings) };
    try {
      const { booking, emails } = await bookCall(admin, {
        startsAt: new Date(at).toISOString(), timeZone: isTimeZone(lead.time_zone) ? lead.time_zone : settings.booking_time_zone, token: lead.booking_token,
        fullName: lead.full_name, companyName: lead.company_name, email: lead.email, phone: "", visitId: lead.visit_id, page: null,
      });
      after(async () => {
        for (const email of emails) await deliverEmail(admin, email);
      });
      return { startsAt: booking.starts_at };
    } catch (err) {
      if (err instanceof BookingError) throw new StaffError(err.message);
      throw err;
    }
  });
}
