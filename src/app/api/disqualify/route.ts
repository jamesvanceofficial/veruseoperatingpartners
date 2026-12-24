import { NextResponse } from "next/server";
import { disqualify, DisqualifyError } from "@/modules/opportunities/disqualify";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { firstProblem, text } from "@/shared/validate";

/** "Disqualify" on a lead, a deal or a company. */
export async function POST(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const problem = firstProblem({ reason: "", ...body }, { reason: text("The reason") });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const id = (value: unknown) => (typeof value === "string" && value ? value : undefined);
  try {
    const result = await disqualify(createAdminClient(), { leadId: id(body.leadId), opportunityId: id(body.opportunityId), orgId: id(body.orgId) }, String(body.reason).slice(0, 200), guard.userId);
    return NextResponse.json({ data: result });
  } catch (err) {
    if (err instanceof DisqualifyError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[pipeline] not disqualified:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }
}
