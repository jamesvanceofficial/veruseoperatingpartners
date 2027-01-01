import type { SupabaseClient } from "@supabase/supabase-js";
import type { PipelineStage } from "./labels";
import { STAGE_STEP, stageOfStep, type PathStep } from "./path";
import { isDisqualified, isDisqualifiedReason, stageAfter, type DealEvent } from "./moves";

/** Why a stage changed, kept with the change. `automatic` is worked out from changedBy when left out. */
export type Why = { reason?: string | null; automatic?: boolean; /** Chosen by a person: the path step goes there, backwards too. */ step?: number };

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
  changedBy: string | null,
  why: Why = {}
): Promise<void> {
  if (fromStage === toStage) return;

  const nowIso = new Date().toISOString();
  const { error: updateError } = await admin
    .from("opportunities")
    .update({ stage: toStage, stage_changed_at: nowIso, ...(why.step ? { path_step: why.step, path_by_hand_at: nowIso } : {}) })
    .eq("id", opportunityId);
  if (updateError) throw updateError;

  const { error: historyError } = await admin
    .from("opportunity_stage_history")
    .insert({ opportunity_id: opportunityId, from_stage: fromStage, to_stage: toStage, changed_by: changedBy, reason: why.reason?.trim() || null, automatic: why.automatic ?? changedBy === null });
  if (historyError) throw historyError;
}

/** A move that isn't allowed, with the reason in plain words. */
export class MoveError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** What has to be true for a stage chosen by a person or an API key. Returns the problem, or null. */
export function handMoveProblem(current: { stage: string; lost_reason: string | null }, to: string, reason: string | null): string | null {
  if (current.stage === to) return null;
  if (isDisqualified(current)) return "This business is marked as not a fit. Bring it back with the button on its page first: that also turns its emails back on.";
  if (to !== "lost" && to !== "nurture") return null;
  if (!reason) return `Say in a few words why it goes to ${to === "lost" ? "Lost" : "Nurture"}.`;
  if (isDisqualifiedReason(reason)) return "Use Mark as not a fit on the business page instead: it also stops their emails.";
  return null;
}

/** The board, the edit form and the API all move a business through here. Lost and Nurture always carry a reason. */
export async function moveByHand(admin: SupabaseClient, opportunityId: string, to: PipelineStage, reason: string | null, changedBy: string | null, automatic?: boolean): Promise<void> {
  const { data, error } = await admin.from("opportunities").select("stage, lost_reason").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  if (!data) throw new MoveError("That business is no longer in the pipeline. Reload the page.", 404);
  const current = data as { stage: string; lost_reason: string | null };
  const problem = handMoveProblem(current, to, reason);
  if (problem) throw new MoveError(problem, isDisqualified(current) ? 409 : 400);
  if (current.stage === to) return;
  if (to === "lost") {
    const { error: reasonError } = await admin.from("opportunities").update({ lost_reason: reason }).eq("id", opportunityId);
    if (reasonError) throw reasonError;
  }
  await transitionStage(admin, opportunityId, current.stage, to, changedBy, { reason, automatic, step: to === "lost" || to === "nurture" ? undefined : STAGE_STEP[to] });
}

/** One click on the path bar. Goes either way, is logged with who did it, and counts from then on: nothing older moves the business again. */
export async function moveToStep(admin: SupabaseClient, opportunityId: string, step: PathStep, changedBy: string): Promise<void> {
  const { data, error } = await admin.from("opportunities").select("org_id, stage, lost_reason, path_step").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  if (!data) throw new MoveError("That business is no longer in the pipeline. Reload the page.", 404);
  const now = data as { org_id: string; stage: PipelineStage; lost_reason: string | null; path_step: number };
  const parked = now.stage === "lost" || now.stage === "nurture";
  if (isDisqualified(now)) throw new MoveError(handMoveProblem(now, "lead", null)!, 409);
  if (now.path_step === step && !parked) return;
  const accepted = step === 4 ? await admin.from("proposals").select("id", { count: "exact", head: true }).eq("org_id", now.org_id).eq("status", "accepted") : null;
  if (accepted?.error) throw accepted.error;
  const stage = accepted?.count ? "client" : step === 3 && now.stage === "call_held" ? "call_held" : stageOfStep(step);
  const at = new Date().toISOString();
  const saved = await admin.from("opportunities").update({ path_step: step, path_by_hand_at: at, stage, ...(stage === now.stage ? {} : { stage_changed_at: at }) }).eq("id", opportunityId);
  if (saved.error) throw saved.error;
  const logged = await admin.from("opportunity_stage_history").insert({ opportunity_id: opportunityId, from_stage: now.stage, to_stage: stage, changed_by: changedBy, automatic: false, from_step: now.path_step, to_step: step });
  if (logged.error) throw logged.error;
  if (step >= 5) {
    const client = await admin.from("organizations").update({ type: "active_client", status: "active" }).eq("id", now.org_id).eq("type", "prospect").eq("is_demo", false);
    if (client.error) throw client.error;
  }
}

/** Payments and builds move a business along the path. Safe to run at any time; a failure is only logged, the next run catches up. */
export async function reconcilePath(admin: SupabaseClient): Promise<number> {
  const { data, error } = await admin.rpc("fn_path_reconcile");
  if (error) console.error("[path] not worked out:", error.message);
  return Number(data ?? 0);
}

const EVENT_REASON: Record<DealEvent, string> = {
  assessment_finished: "they finished the assessment",
  call_booked: "they booked a call",
  call_held: "the call was held",
  proposal_sent: "the proposal was sent",
  proposal_accepted: "they accepted the proposal",
  proposal_declined: "they declined the proposal",
};

/** Applies an event to a deal by the rules in moves.ts. Every automatic move goes through here. Returns true when the deal moved. */
export async function advanceDeal(admin: SupabaseClient, opportunityId: string | null, event: DealEvent, changedBy: string | null = null, reason: string = EVENT_REASON[event]): Promise<boolean> {
  if (!opportunityId) return false;
  const { data: deal, error } = await admin.from("opportunities").select("stage, lost_reason").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  const to = deal ? stageAfter(deal as { stage: string; lost_reason: string | null }, event) : null;
  if (!to) return false;
  await transitionStage(admin, opportunityId, deal!.stage as string, to, changedBy, { reason });
  return true;
}

/** The same, for a public form or link: a deal that couldn't be moved must never fail the visitor's own request. */
export async function advanceDealQuietly(admin: SupabaseClient, opportunityId: string | null, event: DealEvent, changedBy: string | null = null): Promise<void> {
  try {
    await advanceDeal(admin, opportunityId, event, changedBy);
  } catch (err) {
    console.error(`[pipeline] business not moved after ${event}:`, err instanceof Error ? err.message : JSON.stringify(err));
  }
}
