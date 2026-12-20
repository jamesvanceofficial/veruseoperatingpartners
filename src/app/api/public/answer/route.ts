import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { BookingError } from "@/modules/automation/booking";
import { deliverEmail } from "@/modules/automation/email";
import { answerByToken } from "@/modules/automation/outcome";

/**
 * Stage 51 — the "Call happened" / "No-show" buttons in James's email. No
 * login: the private token is the only credential. POST only, so a mail
 * scanner that opens every link can't answer for him.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (body?.outcome !== "held" && body?.outcome !== "no_show") return NextResponse.json({ error: "This link isn't valid." }, { status: 400 });
  const admin = createAdminClient();
  try {
    const result = await answerByToken(admin, typeof body.token === "string" ? body.token : "", body.outcome);
    if (!result) return NextResponse.json({ error: "This link isn't valid, or the call has been moved since." }, { status: 404 });
    const { emailId, ...data } = result;
    if (emailId) after(() => deliverEmail(admin, emailId));
    return NextResponse.json({ data });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[automation] call answer not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Please try again in a moment." }, { status: 500 });
  }
}
