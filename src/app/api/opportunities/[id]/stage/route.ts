import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { emptyToNull } from "@/shared/format";
import { PIPELINE_STAGES, type PipelineStage } from "@/modules/opportunities/labels";
import { MoveError, moveByHand } from "@/modules/opportunities/stageTransition";

/** Dedicated, minimal endpoint for the kanban board's drag-and-drop — moves one card, nothing else. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const stage = typeof body?.stage === "string" ? body.stage : "";
  if (!PIPELINE_STAGES.includes(stage as (typeof PIPELINE_STAGES)[number])) {
    return NextResponse.json({ error: "Invalid pipeline stage." }, { status: 400 });
  }

  try {
    await moveByHand(createAdminClient(), id, stage as PipelineStage, emptyToNull(body?.reason)?.slice(0, 200) ?? null, guard.userId);
  } catch (err) {
    if (err instanceof MoveError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("[pipeline] not moved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }

  return NextResponse.json({ data: { id, stage } });
}
