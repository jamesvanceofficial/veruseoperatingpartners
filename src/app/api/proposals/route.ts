import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { createProposalFromAssessment, createProposalFromDeal } from "@/modules/proposals/data";

export async function POST(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const assessmentId = typeof body?.assessmentId === "string" ? body.assessmentId : "";
  const opportunityId = typeof body?.opportunityId === "string" ? body.opportunityId : "";
  if (!assessmentId && !opportunityId) return NextResponse.json({ error: "Choose the business the proposal is for." }, { status: 400 });

  const admin = createAdminClient();
  try {
    const { id } = assessmentId ? await createProposalFromAssessment(admin, assessmentId, guard.userId) : await createProposalFromDeal(admin, opportunityId, guard.userId);
    return NextResponse.json({ data: { id } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate the proposal.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
