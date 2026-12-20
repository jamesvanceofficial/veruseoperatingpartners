import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { BookingError, cancelCall, getBookingByToken, rescheduleCall } from "@/modules/automation/booking";
import { deliverEmail, hasStopped } from "@/modules/automation/email";
import { isTimeZone } from "@/modules/automation/time";

/** Stage 50 — moves or cancels a booked call. The private link's token is the only credential. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const admin = createAdminClient();
  try {
    const booking = await getBookingByToken(admin, typeof body?.token === "string" ? body.token : "");
    if (!booking) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });

    let emails: string[];
    let startsAt = booking.starts_at;
    if (body.action === "cancel") {
      ({ emails } = await cancelCall(admin, booking));
    } else if (body.action === "reschedule") {
      const at = Date.parse(String(body.startsAt ?? ""));
      if (Number.isNaN(at)) return NextResponse.json({ error: "Pick a new time for your call." }, { status: 400 });
      const moved = await rescheduleCall(admin, booking, new Date(at).toISOString(), isTimeZone(body.timeZone) ? body.timeZone : booking.visitor_time_zone);
      emails = moved.emails;
      startsAt = moved.booking.starts_at;
    } else {
      return NextResponse.json({ error: "Nothing to do." }, { status: 400 });
    }
    after(async () => {
      for (const id of emails) await deliverEmail(admin, id);
    });
    return NextResponse.json({ data: { startsAt, manage: booking.manage_token, emailed: !(await hasStopped(admin, booking.visitor_email)) } });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("[automation] call change failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't go through. Please try again in a moment." }, { status: 500 });
  }
}
