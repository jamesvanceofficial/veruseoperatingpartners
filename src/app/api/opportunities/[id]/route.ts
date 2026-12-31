import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { emptyToNull, numberOrNull } from "@/shared/format";
import { PIPELINE_STAGES, type PipelineStage } from "@/modules/opportunities/labels";
import { isDisqualifiedReason } from "@/modules/opportunities/moves";
import { handMoveProblem, MoveError, moveByHand } from "@/modules/opportunities/stageTransition";
import { amount, day, firstProblem } from "@/shared/validate";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const admin = createAdminClient();
  const { error } = await admin.from("opportunities").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: { id } });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const problem = firstProblem(body, {
    expected_value: amount("Expected value"),
    probability: amount("Probability", { max: 100, whole: true }),
    next_action_date: day("The next action date"),
  });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const orgId = emptyToNull(body.org_id);
  if (!orgId) return NextResponse.json({ error: "Choose the business." }, { status: 400 });

  const stage = emptyToNull(body.stage);
  if (!stage || !PIPELINE_STAGES.includes(stage as (typeof PIPELINE_STAGES)[number])) {
    return NextResponse.json({ error: "Invalid pipeline stage." }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: current, error: currentError } = await admin.from("opportunities").select("stage, lost_reason").eq("id", id).maybeSingle();
  if (currentError) return NextResponse.json({ error: currentError.message }, { status: 500 });
  if (!current) return NextResponse.json({ error: "That business is no longer in the pipeline. Reload the page." }, { status: 404 });
  // The reason is asked for with the move; on a business that stays Lost it can be corrected.
  const reason = emptyToNull(body.stage_reason)?.slice(0, 200) ?? null;
  const refused = handMoveProblem(current as { stage: string; lost_reason: string | null }, stage, reason);
  if (refused) return NextResponse.json({ error: refused }, { status: 400 });
  const corrected = stage === "lost" && current.stage === "lost" && reason && !isDisqualifiedReason(current.lost_reason) && !isDisqualifiedReason(reason) ? { lost_reason: reason } : {};

  const { error: updateError } = await admin
    .from("opportunities")
    .update({
      org_id: orgId,
      primary_contact_id: emptyToNull(body.primary_contact_id),
      owner: emptyToNull(body.owner),
      source: emptyToNull(body.source),
      expected_value: numberOrNull(body.expected_value),
      probability: numberOrNull(body.probability),
      pain_points: emptyToNull(body.pain_points),
      business_goals: emptyToNull(body.business_goals),
      next_action: emptyToNull(body.next_action),
      next_action_date: emptyToNull(body.next_action_date),
      notes: emptyToNull(body.notes),
      ...corrected,
    })
    .eq("id", id);
  if (updateError) return NextResponse.json({ error: updateError.message }, { status: 500 });

  try {
    await moveByHand(admin, id, stage as PipelineStage, reason, guard.userId);
  } catch (err) {
    if (err instanceof MoveError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[pipeline] not moved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ data: { id, org_id: orgId } });
}
