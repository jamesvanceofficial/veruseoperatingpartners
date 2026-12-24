import { after, NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { BookingError } from "@/modules/automation/booking";
import { deliverEmail } from "@/modules/automation/email";
import { recordOutcome } from "@/modules/automation/outcome";

/** "Mark as held" / "Mark as no-show" on the meeting page. A no-show sends the visitor the missed-call email. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (body?.outcome !== "held" && body?.outcome !== "no_show") return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

  const admin = createAdminClient();
  try {
    const { emailId, ...data } = await recordOutcome(admin, id, body.outcome, guard.userId);
    if (emailId) after(() => deliverEmail(admin, emailId));
    return NextResponse.json({ data });
  } catch (err) {
    if (err instanceof BookingError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[automation] outcome not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }
}
