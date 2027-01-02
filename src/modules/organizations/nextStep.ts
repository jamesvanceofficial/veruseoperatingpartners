// Pure. "Next step" on a business page: one sentence and at most one button of its own, chosen from
// where the business stands. Call, Text, Email and booking the call are always beside it.
import { closeMeter, type PathStep, type Place } from "../opportunities/path";

export type NextStepInput = {
  orgId: string;
  step: PathStep | null;
  place: Place;
  /** The disqualification was made by a rule, so it is undone rather than requalified. */
  automatic: boolean;
  /** Their next booked call. */
  call: { meetingId: string; at: string } | null;
  /** A call has taken place. */
  callHeld: boolean;
  /** They wait for an answer in the conversation. */
  waiting: boolean;
  proposal: { id: string; status: "draft" | "sent" | "accepted" | "declined"; viewed: boolean } | null;
  /** A finished assessment is there to write a proposal from. */
  assessmentReady: boolean;
  /** A build payment that is late. */
  paymentLate: boolean;
  packageId: string | null;
};
export type NextStep = { line: string; button: { kind: "link"; label: string; href: string } | { kind: "restore" } | { kind: "review" } | { kind: "proposal" } | null };

const link = (label: string, href: string) => ({ kind: "link" as const, label, href });

export function nextStep(b: NextStepInput): NextStep {
  if (b.place === "review") return { line: "Decide whether this is a real business owner. Nothing is sent to them until you do.", button: { kind: "review" } };
  if (b.place === "not_a_fit") return { line: `Nothing to do. If this was wrong, ${b.automatic ? "undo it" : "bring them back"}.`, button: { kind: "restore" } };
  if (b.place === "lost") return { line: "Nothing to do. If they come back, press the step they are on now.", button: null };
  if (b.step === null || b.place === "inactive") return { line: "They aren't in the pipeline.", button: link("Add to the pipeline", `/crm-pipeline/new?org_id=${b.orgId}`) };
  if (b.waiting) return { line: "They are waiting for an answer. Read what they said and reply.", button: link("Reply", "#conversation") };
  if (b.place === "nurture") return { line: "Not now, but maybe later. Check in with them.", button: null };
  if (b.place === "started") return { line: "They typed their details on the last step of the form and never sent it. They didn't tick the agreement, so nothing goes out by itself. Call them, or write to them yourself.", button: null };
  const proposal = b.proposal && b.proposal.status !== "declined" ? b.proposal : null;
  if (b.paymentLate) return { line: "A payment is late. Ask them about it.", button: link("See the payments", "#payments") };
  if (b.call && closeMeter(b.step) < 5) return { line: "Their call is booked. Read their assessment below before you talk.", button: link("Open the call", `/meetings/${b.call.meetingId}`) };
  switch (b.step) {
    case 1:
      return { line: "They haven't finished the free assessment. Call them, and book the call or help them finish it.", button: null };
    case 2:
      return { line: "They finished the assessment and haven't booked a call. Call them and agree on a time.", button: null };
    case 3:
      if (proposal) return { line: "Their proposal is written. Check it and send it.", button: link("Open the proposal", `/proposals/${proposal.id}`) };
      if (!b.callHeld) return { line: "Their call didn't happen. Call them and agree on a new time.", button: null };
      if (b.assessmentReady) return { line: "The call is done. Write their proposal while it's fresh.", button: { kind: "proposal" } };
      return { line: "The call is done. A proposal needs a finished assessment, so get that first.", button: null };
    case 4:
      if (proposal?.status === "accepted") return { line: "They said yes. Get the first payment in.", button: link("See the payments", "#payments") };
      return { line: proposal?.viewed ? "They opened the proposal and haven't answered. Call and ask what is holding them back." : "They have the proposal and haven't opened it yet. Ask whether it arrived.", button: proposal ? link("Open the proposal", `/proposals/${proposal.id}`) : null };
    case 5:
      return { line: "They paid. Start the build.", button: b.packageId ? link("Open the build", `/build-packages/${b.packageId}`) : null };
    case 6:
      return { line: "Keep the build moving, and tell them how it's going.", button: b.packageId ? link("Open the build", `/build-packages/${b.packageId}`) : null };
    case 7:
      return { line: "They are a client. Look after them, and ask what they need next.", button: null };
  }
}
