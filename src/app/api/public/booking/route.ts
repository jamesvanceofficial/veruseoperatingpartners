import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { bookCall, BookingError } from "@/modules/automation/booking";
import { deliverEmail } from "@/modules/automation/email";
import { tooMany } from "@/modules/automation/rateLimit";
import { readRefQuietly } from "@/modules/outreach/state";
import { isTimeZone } from "@/modules/automation/time";

/** Stage 50 — books a call from /book, /book/<token> or the thank-you page. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const field = (key: string, max: number) => (typeof body?.[key] === "string" ? body[key].trim().slice(0, max) : "");
  const token = field("token", 64) || null;
  const fullName = field("fullName", 120);
  const companyName = field("companyName", 160);
  const email = field("email", 200);
  const phone = field("phone", 40);
  const at = Date.parse(field("startsAt", 40));

  if (Number.isNaN(at)) return NextResponse.json({ error: "Pick a time for your call." }, { status: 400 });
  if (!isTimeZone(body?.timeZone)) return NextResponse.json({ error: "We couldn't read your time zone. Reload the page and try again." }, { status: 400 });
  if (!token) {
    if (!fullName || !companyName) return NextResponse.json({ error: "Enter your name and your company's name." }, { status: 400 });
    if (!/^[^\s@"<>(),;:\\]+@[^\s@"<>(),;:\\]+\.[^\s@"<>(),;:\\]+$/.test(email)) return NextResponse.json({ error: "Enter an email we can send the invite to." }, { status: 400 });
    if (phone.replace(/\D/g, "").length < 7) return NextResponse.json({ error: "Enter a phone number we can call." }, { status: 400 });
  }
  if (tooMany(request, 10)) return NextResponse.json({ error: "Too many tries. Please wait an hour and try again." }, { status: 429 });

  const admin = createAdminClient();
  try {
    const { booking, emails } = await bookCall(admin, {
      startsAt: new Date(at).toISOString(),
      timeZone: body.timeZone,
      token,
      fullName,
      companyName,
      email,
      phone,
      visitId: body.visitId,
      page: body.page,
      ref: await readRefQuietly(admin, request),
    });
    after(async () => {
      for (const id of emails) await deliverEmail(admin, id);
    });
    return NextResponse.json({ data: { startsAt: booking.starts_at, manage: booking.manage_token } });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
    console.error("[automation] booking failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't go through. Please try again in a moment." }, { status: 500 });
  }
}
