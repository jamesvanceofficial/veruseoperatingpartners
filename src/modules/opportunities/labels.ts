export const PIPELINE_STAGES = ["lead", "assessment_finished", "call_booked", "call_held", "proposal_sent", "client", "lost", "nurture"] as const;
export type PipelineStage = (typeof PIPELINE_STAGES)[number];

export const STAGE_LABELS: Record<PipelineStage, string> = {
  lead: "Lead",
  assessment_finished: "Assessment finished",
  call_booked: "Call booked",
  call_held: "Call held",
  proposal_sent: "Proposal sent",
  client: "Client",
  lost: "Lost",
  nurture: "Nurture",
};

/** Won reads green, dead reads red, parked reads yellow, everything still in motion wears the accent. */
export const STAGE_TONE: Record<PipelineStage, "neutral" | "accent" | "green" | "yellow" | "red"> = {
  lead: "accent",
  assessment_finished: "accent",
  call_booked: "accent",
  call_held: "accent",
  proposal_sent: "accent",
  client: "green",
  lost: "red",
  nurture: "yellow",
};
