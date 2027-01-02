// Browser only. Reports a funnel step to our own database. Never waits and never fails out loud.
import { getVisitId } from "./visit";

export type BrowserStep = "form_submitted" | "assessment_started" | "question_answered" | "result_viewed" | "booking_clicked";

/** `value`: the answer 0-3, or null for "doesn't apply to my business". */
export function sendStep(step: BrowserStep, answer?: { question: number; value: number | null }): void {
  post({ step, ...answer });
}

/** Stage 74: the step of the lead form that just appeared, 1 to 7, and 8 once it is sent. */
export function sendFormStep(question: number): void {
  post({ step: "form_step", question });
}
/** The button they pressed after sending the form. */
export const sendFormChoice = (step: "next_assessment" | "next_booking"): void => post({ step });

function post(what: object): void {
  // keepalive: a button may leave the page straight away.
  fetch("/api/public/funnel", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitId: getVisitId(), ...what }) }).catch(() => {});
}
