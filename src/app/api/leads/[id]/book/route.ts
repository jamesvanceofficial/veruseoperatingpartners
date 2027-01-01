import { after } from "next/server";
import { handle } from "@/modules/assistant/route";
import { bookable, bookForLead } from "@/modules/automation/bookForLead";
import { getOpenSlots } from "@/modules/automation/booking";
import { deliverEmail } from "@/modules/automation/email";
import { isUuid } from "@/modules/automation/leads";
import { getAutomationSettings } from "@/modules/automation/settings";

/** Stage 70 — "Book the call for them": without a time it lists the open ones, with a time it books it. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(request, "staff", "a booking by staff", async ({ admin, body }) => {
    const lead = await bookable(admin, isUuid(id) ? id : null);
    const at = typeof body.startsAt === "string" ? Date.parse(body.startsAt) : NaN;
    if (Number.isNaN(at)) return { slots: await getOpenSlots(admin, await getAutomationSettings(admin)) };
    const booked = await bookForLead(admin, lead, new Date(at).toISOString());
    after(async () => {
      for (const email of booked.emails) await deliverEmail(admin, email);
    });
    return { startsAt: booked.startsAt };
  });
}
