import { notFound } from "next/navigation";
import { createAdminClient } from "@/shared/supabase/admin";
import { BookingStage } from "@/modules/automation/BookingStage";
import { getBookingByToken, leadOf } from "@/modules/automation/booking";
import { ManageCall } from "@/modules/automation/ManageCall";
import { formatCallTime } from "@/modules/automation/time";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = {
  ...pageMetadata({ title: "Your Call | VERUS Operating Partners", description: "Reschedule or cancel your call.", path: "/book", noindex: true }),
  referrer: "no-referrer" as const,
};

/** The visitor's own link for one booked call: reschedule or cancel. The token is the only credential. */
export default async function CallPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ do?: string | string[] }> }) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const admin = createAdminClient();
  const booking = await getBookingByToken(admin, token);
  if (!booking) notFound();

  const lead = await leadOf(admin, booking);
  const rebook = lead ? `/book/${lead.booking_token}` : "/book";
  const when = formatCallTime(booking.starts_at, booking.visitor_time_zone);
  const open = booking.status === "booked" && new Date(booking.starts_at) > new Date();

  if (!open) {
    return (
      <BookingStage title={booking.status === "cancelled" ? "This call is cancelled." : "This call's time has passed."} lead={`It was set for ${when}.`}>
        <div className="lead-form">
          <h2 className="text-[24px] leading-tight sm:text-[28px]">Still want to talk?</h2>
          <a href={rebook} className="btn btn-primary btn-lg self-start">
            Pick a new time
          </a>
        </div>
      </BookingStage>
    );
  }

  const start = query.do === "cancel" || query.do === "reschedule" ? query.do : "view";
  return (
    <BookingStage title="Your call with VERUS." lead={`${when}. About 30 minutes.`}>
      <ManageCall token={token} start={start} rebookHref={rebook} />
    </BookingStage>
  );
}
