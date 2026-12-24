// Pure. The stage rules (Stage 58): what the ten old stages became, and
// which stage an event moves a deal to on its own.
import { PIPELINE_STAGES, type PipelineStage } from "./labels";

/** The same mapping migration 0068 applied to every deal and history row. */
export const OLD_STAGES: Record<string, PipelineStage> = {
  lead: "lead",
  discovery_scheduled: "call_booked",
  discovery_completed: "call_held",
  assessment_proposed: "call_held",
  assessment_sold: "call_held",
  build_package_proposed: "proposal_sent",
  build_package_sold: "client",
  support_subscription_active: "client",
  lost: "lost",
  nurture: "nurture",
};

export type DealEvent = "assessment_finished" | "call_booked" | "call_held" | "proposal_sent" | "proposal_accepted" | "proposal_declined";

const TARGET: Record<DealEvent, PipelineStage> = {
  assessment_finished: "assessment_finished",
  call_booked: "call_booked",
  call_held: "call_held",
  proposal_sent: "proposal_sent",
  proposal_accepted: "client",
  proposal_declined: "nurture",
};

/** Follow-up email runs in these stages only. */
export const FOLLOW_UP_STAGES: readonly string[] = ["lead", "assessment_finished"];
/** Past these, a deal has moved on from its call. */
export const BEFORE_CALL_HELD: readonly string[] = ["lead", "assessment_finished", "call_booked"];

export const isDisqualifiedReason = (reason: string | null | undefined): boolean => /^disqualified/i.test(reason ?? "");
export const isDisqualified = (deal: { stage: string | null; lost_reason: string | null }): boolean => deal.stage === "lost" && isDisqualifiedReason(deal.lost_reason);

/**
 * Where an event moves a deal, or null to leave it alone. Never backwards.
 * Lost and Nurture are parked by hand: finishing an assessment or a call
 * being held doesn't undo that, but a new booking, a proposal sent or a
 * signature does. A disqualified deal comes back only for a proposal.
 */
export function stageAfter(deal: { stage: string; lost_reason: string | null }, event: DealEvent): PipelineStage | null {
  const to = TARGET[event];
  const parked = deal.stage === "lost" || deal.stage === "nurture";
  if (event === "proposal_declined") return parked || deal.stage === "client" ? null : to;
  if (parked) {
    if (event === "assessment_finished" || event === "call_held") return null;
    if (event === "call_booked" && isDisqualified({ stage: deal.stage, lost_reason: deal.lost_reason })) return null;
    return to;
  }
  return PIPELINE_STAGES.indexOf(to) > PIPELINE_STAGES.indexOf(deal.stage as PipelineStage) ? to : null;
}
