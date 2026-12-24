// Browser only. Reports a funnel step to our own database. Never waits and never fails out loud.
import { getVisitId } from "./visit";

export type BrowserStep = "form_submitted" | "assessment_started" | "question_answered" | "result_viewed" | "booking_clicked";

/** `value`: the answer 0-3, or null for "doesn't apply to my business". */
export function sendStep(step: BrowserStep, answer?: { question: number; value: number | null }): void {
  // keepalive: the booking button leaves the page straight away.
  fetch("/api/public/funnel", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step, visitId: getVisitId(), ...answer }) }).catch(() => {});
}
