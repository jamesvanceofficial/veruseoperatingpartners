import { NextResponse } from "next/server";
import { unsubscribe } from "@/modules/outreach/state";
import { createAdminClient } from "@/shared/supabase/admin";

/**
 * Stage 64 — ends all outreach to an address, for good. Used by the
 * unsubscribe page (token in the body) and by the mail app's own button
 * (token in the address, RFC 8058). POST only, so a scanner that opens every
 * link in an email can't trigger it.
 */
export async function POST(request: Request) {
  const fromAddress = new URL(request.url).searchParams.get("token");
  const body = fromAddress ? null : await request.json().catch(() => null);
  const token = fromAddress ?? (typeof body?.token === "string" ? body.token : "");
  // The link in "Send test to me" belongs to nobody.
  if (token === "test") return NextResponse.json({ data: { stopped: true } });
  try {
    if (!(await unsubscribe(createAdminClient(), token))) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
    return NextResponse.json({ data: { stopped: true } });
  } catch (err) {
    console.error("[outreach] unsubscribe failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't go through. Please try again." }, { status: 500 });
  }
}
