import { NextResponse } from "next/server";
import { isUuid } from "@/modules/automation/leads";
import { DisqualifyError, requalify } from "@/modules/opportunities/disqualify";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

/** "Undo" and "Requalify" on a disqualified business. */
export async function POST(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  if (!isUuid(body?.opportunityId)) return NextResponse.json({ error: "That business is no longer there. Reload the page." }, { status: 400 });
  try {
    return NextResponse.json({ data: await requalify(createAdminClient(), body.opportunityId, guard.userId) });
  } catch (err) {
    if (err instanceof DisqualifyError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[pipeline] not requalified:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }
}
