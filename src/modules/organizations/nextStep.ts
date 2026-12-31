// Pure. "What to do next" on a business page: one line and one main button, chosen from the stage.
import type { PipelineStage } from "../opportunities/labels";

export type NextStepInput = {
  orgId: string;
  stage: PipelineStage | null;
  opportunityId: string | null;
  disqualified: boolean;
  /** The disqualification was made by a rule, so it is undone rather than requalified. */
  automatic: boolean;
  needsReview: boolean;
  activeClient: boolean;
  phone: string | null;
  email: string | null;
  /** Their next booked call, else the last one held. */
  meetingId: string | null;
  proposal: { id: string; status: "draft" | "sent" | "accepted" | "declined" } | null;
  /** A finished assessment is there to write a proposal from. */
  assessmentReady: boolean;
  packageId: string | null;
};
export type NextStep = { line: string; button: { kind: "link"; label: string; href: string } | { kind: "restore" } | { kind: "review" } | { kind: "proposal" } };

const link = (label: string, href: string) => ({ kind: "link" as const, label, href });

function reach(b: NextStepInput) {
  if (b.phone) return link("Call them", `tel:${b.phone.replace(/[^\d+]/g, "")}`);
  if (b.email) return link("Email them", `mailto:${b.email}`);
  return link("Add a phone or email", "#contacts");
}

export function nextStep(b: NextStepInput): NextStep {
  if (b.needsReview) return { line: "Decide whether this is a real business owner. Nothing is sent to them until you do.", button: { kind: "review" } };
  if (b.disqualified) return { line: `Nothing to do. If this was wrong, ${b.automatic ? "undo it" : "requalify them"} and follow-up starts again.`, button: { kind: "restore" } };
  const proposal = b.proposal && b.proposal.status !== "declined" ? b.proposal : null;
  switch (b.stage) {
    case "lead":
      return { line: "They haven't finished the free assessment. Reach out and get it done, or book the call.", button: reach(b) };
    case "assessment_finished":
      return { line: "They finished the assessment and haven't booked. Reach out and book the results call.", button: reach(b) };
    case "call_booked":
      return { line: "Read their assessment below, then hold the call.", button: b.meetingId ? link("Open the call", `/meetings/${b.meetingId}`) : reach(b) };
    case "call_held":
      if (proposal) return { line: "Their proposal is written. Check it and send it.", button: link("Open the proposal", `/proposals/${proposal.id}`) };
      if (b.assessmentReady) return { line: "The call is done. Write their proposal while it's fresh.", button: { kind: "proposal" } };
      return { line: "The call is done. A proposal needs a finished assessment, so get that first.", button: reach(b) };
    case "proposal_sent":
      return { line: "They have the proposal. Follow up until they answer.", button: proposal ? link("Open the proposal", `/proposals/${proposal.id}`) : reach(b) };
    case "client":
      return b.packageId ? { line: "They are a client. Keep the build moving.", button: link("Open the build", `/build-packages/${b.packageId}`) } : { line: "They are a client. No build package is on file.", button: link("See support and subscription", "#support") };
    case "nurture":
      return { line: "Not now, but maybe later. Check in with them.", button: reach(b) };
    case "lost":
      return { line: "Nothing to do. If they come back, change the stage.", button: link("Change the stage", `/crm-pipeline/${b.opportunityId}/edit`) };
    default:
      if (b.activeClient) return { line: "They are a client. Look after them.", button: b.packageId ? link("Open the build", `/build-packages/${b.packageId}`) : link("See support and subscription", "#support") };
      return { line: "They aren't in the pipeline yet.", button: link("Add to the pipeline", `/crm-pipeline/new?org_id=${b.orgId}`) };
  }
}
