import { NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { getBookingByToken, getOpenSlots } from "@/modules/automation/booking";
import { getAutomationSettings } from "@/modules/automation/settings";

/** Stage 50 — open call times for the next 14 days. Times only: nothing about what fills the rest of the calendar. */
export async function GET(request: Request) {
  const admin = createAdminClient();
  try {
    const manage = new URL(request.url).searchParams.get("call");
    const moving = manage ? await getBookingByToken(admin, manage) : null;
    const slots = await getOpenSlots(admin, await getAutomationSettings(admin), moving ?? undefined);
    return NextResponse.json({ data: { slots } }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[automation] slots failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "We couldn't load the open times. Please try again." }, { status: 500 });
  }
}
