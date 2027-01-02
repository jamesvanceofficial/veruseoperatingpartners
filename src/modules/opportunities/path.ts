// Pure. The seven steps from stranger to client (Stage 70), and how close a business is to signing.
// The stages underneath stay as they were: a step says how far a business has come, a stage also
// whether it is parked (Lost, Nurture). The same mapping is fn_stage_step() in the database.
import type { PipelineStage } from "./labels";

export type PathStep = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export const STEPS: { step: PathStep; label: string; /** Said on Today and in the pipeline. */ plural: string }[] = [
  { step: 1, label: "New lead", plural: "New leads" },
  { step: 2, label: "Assessment done", plural: "Assessment done" },
  { step: 3, label: "Call booked", plural: "Call booked" },
  { step: 4, label: "Proposal sent", plural: "Proposal sent" },
  { step: 5, label: "Deposit paid", plural: "Deposit paid" },
  { step: 6, label: "In build", plural: "In build" },
  { step: 7, label: "Active client", plural: "Active clients" },
];
export const stepLabel = (step: number | null | undefined): string => STEPS.find((s) => s.step === step)?.label ?? "Not on the path";
export const isStep = (n: unknown): n is PathStep => STEPS.some((s) => s.step === n);

/** Lost and Nurture keep the step they were on, so they have none of their own. "Client" is an accepted proposal: paid comes next. */
export const STAGE_STEP: Record<Exclude<PipelineStage, "lost" | "nurture">, PathStep> = { lead: 1, assessment_finished: 2, call_booked: 3, call_held: 3, proposal_sent: 4, client: 4 };
export const stageOfStep = (step: PathStep): PipelineStage => (["lead", "assessment_finished", "call_booked", "proposal_sent", "client", "client", "client"] as const)[step - 1];

/** Lead in, assessment done, call booked, proposal sent, deposit paid: the steps to a signed client. */
export const CLOSE_STEPS = 5;
export const closeMeter = (step: number | null | undefined): number => Math.max(0, Math.min(step ?? 0, CLOSE_STEPS));
export const closeMeterText = (step: number | null | undefined): string => `${closeMeter(step)} of ${CLOSE_STEPS} steps to a signed client`;

/** started (Stage 74): typed a phone or an email on the last step of the form and never sent it. */
export type Place = "open" | "started" | "review" | "not_a_fit" | "lost" | "nurture" | "inactive";
export const PLACE_LABELS: Record<Place, string> = { open: "Open", started: "Started, did not finish", review: "Needs review", not_a_fit: "Not a fit", lost: "Lost", nurture: "Maybe later", inactive: "Inactive" };
export const PLACE_TONE: Record<Place, "accent" | "yellow" | "red" | "neutral"> = { open: "accent", started: "neutral", review: "yellow", not_a_fit: "red", lost: "red", nurture: "yellow", inactive: "neutral" };
