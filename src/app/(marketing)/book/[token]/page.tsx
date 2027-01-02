import { redirect } from "next/navigation";
import { createAdminClient } from "@/shared/supabase/admin";
import { BookingPicker } from "@/modules/automation/BookingPicker";
import { BookingStage, CALL_FACTS } from "@/modules/automation/BookingStage";
import { getUpcomingBooking } from "@/modules/automation/booking";
import { getLeadByToken, getLeadPhone } from "@/modules/automation/leads";
import { firstName } from "@/modules/automation/templates";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = {
  ...pageMetadata({ title: "Book Your Call | VERUS Operating Partners", description: "Pick an open time for your 30-minute call.", path: "/book", noindex: true }),
  referrer: "no-referrer" as const,
};

/** A known lead's own booking link, from their emails. The token is the only credential. */
export default async function BookForLeadPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  const lead = await getLeadByToken(admin, token);
  // An old or mistyped link still gets them to a call.
  if (!lead) redirect("/book");
  const upcoming = await getUpcomingBooking(admin, lead.email, lead.id);
  if (upcoming) redirect(`/call/${upcoming.manage_token}`);
  const phone = await getLeadPhone(admin, lead);
  const first = firstName(lead.full_name);

  return (
    <BookingStage title={first ? `${first}, pick your time.` : "Pick your time."} lead="You tell us how the company runs today. We tell you what we'd build first." facts={CALL_FACTS}>
      <BookingPicker
        booker={{ kind: "lead", token, needsPhone: !phone, summary: `Booking for ${lead.full_name}, ${lead.company_name}. The invite goes to ${lead.email}${phone ? `, and we'll call ${phone}` : ""}.` }}
      />
    </BookingStage>
  );
}
