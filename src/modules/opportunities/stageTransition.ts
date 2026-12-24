import type { SupabaseClient } from "@supabase/supabase-js";
import { stageAfter, type DealEvent } from "./moves";

/**
 * The one place a stage actually changes. Used by both the kanban
 * drag-and-drop endpoint and the full edit form's PATCH route, so a stage
 * change is always logged exactly once, however it happened. No-ops if
 * the stage didn't actually change (editing other fields shouldn't touch
 * stage_changed_at or write a no-op history row). changedBy is null for a
 * transition with no staff actor behind it — a client accepting a
 * proposal via its public share link, for instance; the column itself is
 * nullable for exactly this case.
 */
export async function transitionStage(
  admin: SupabaseClient,
  opportunityId: string,
  fromStage: string | null,
  toStage: string,
  changedBy: string | null
): Promise<void> {
  if (fromStage === toStage) return;

  const nowIso = new Date().toISOString();
  const { error: updateError } = await admin
    .from("opportunities")
    .update({ stage: toStage, stage_changed_at: nowIso })
    .eq("id", opportunityId);
  if (updateError) throw updateError;

  const { error: historyError } = await admin
    .from("opportunity_stage_history")
    .insert({ opportunity_id: opportunityId, from_stage: fromStage, to_stage: toStage, changed_by: changedBy });
  if (historyError) throw historyError;
}

/** Applies an event to a deal by the rules in moves.ts. Every automatic move goes through here. Returns true when the deal moved. */
export async function advanceDeal(admin: SupabaseClient, opportunityId: string | null, event: DealEvent, changedBy: string | null = null): Promise<boolean> {
  if (!opportunityId) return false;
  const { data: deal, error } = await admin.from("opportunities").select("stage, lost_reason").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  const to = deal ? stageAfter(deal as { stage: string; lost_reason: string | null }, event) : null;
  if (!to) return false;
  await transitionStage(admin, opportunityId, deal!.stage as string, to, changedBy);
  return true;
}

/** The same, for a public form or link: a deal that couldn't be moved must never fail the visitor's own request. */
export async function advanceDealQuietly(admin: SupabaseClient, opportunityId: string | null, event: DealEvent, changedBy: string | null = null): Promise<void> {
  try {
    await advanceDeal(admin, opportunityId, event, changedBy);
  } catch (err) {
    console.error(`[pipeline] deal not moved after ${event}:`, err instanceof Error ? err.message : JSON.stringify(err));
  }
}
