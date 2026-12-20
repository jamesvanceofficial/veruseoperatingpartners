import { NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { stopEmails } from "@/modules/automation/leads";

/**
 * Stage 50 — ends follow-up and missed-call email to the address behind the token. Used
 * by the stop page (token in the body) and by the mail app's own
 * "Unsubscribe" button (token in the query, RFC 8058). POST only, so a
 * scanner that opens every link in an email can't trigger it.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const token = new URL(request.url).searchParams.get("token") ?? (typeof body?.token === "string" ? body.token : "");
  try {
    if (!(await stopEmails(createAdminClient(), token))) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
    return NextResponse.json({ data: { stopped: true } });
  } catch (err) {
    console.error("[automation] stop link failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "That didn't go through. Please try again." }, { status: 500 });
  }
}
