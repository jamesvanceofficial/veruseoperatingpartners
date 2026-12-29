import { after, NextResponse } from "next/server";
import { deliverEmail } from "@/modules/automation/email";
import { isUuid } from "@/modules/automation/leads";
import { DisqualifyError } from "@/modules/opportunities/disqualify";
import { approveLead } from "@/modules/opportunities/review";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

/** "Approve" on a lead that needs review. */
export async function POST(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  if (!isUuid(body?.leadId)) return NextResponse.json({ error: "That lead is no longer there. Reload the page." }, { status: 400 });
  const admin = createAdminClient();
  try {
    const { emailId } = await approveLead(admin, body.leadId);
    if (emailId) after(() => deliverEmail(admin, emailId));
    return NextResponse.json({ data: { ok: true } });
  } catch (err) {
    if (err instanceof DisqualifyError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[pipeline] lead not approved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }
}
