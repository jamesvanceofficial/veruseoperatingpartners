// Stage 53 — the free assessment's result copy, shared by the result page
// and the result email so the two can never say different things.

/** What VERUS would fix first, per category. Reproduce exactly. */
export const FIRST_FIX: Record<string, string> = {
  Operations: "We write down how the work gets done and build it into one system, so the day does not depend on you.",
  Systems: "We put your customers, jobs and status in one place your whole team uses.",
  People: "We define the roles and staff the gaps with trained assistants.",
  Leadership: "We move the daily decisions off your desk with clear rules and a system that applies them.",
  Sales: "We build AI and follow-up that answer every lead in seconds and never let a quote go cold.",
  Finance: "We make profit visible on every job and get invoices out the day the work is done.",
  Technology: "We replace the pile of apps with one system and put AI on the repetitive work.",
  Marketing: "We run your advertising and social media, and track every lead back to what produced it.",
  Vision: "We turn where you want to be in three years into a build plan, biggest bottleneck first.",
  "Enterprise Readiness": "We build the systems that let the business stand without you in every decision.",
};

export const RESULTS_CALL_LABEL = "Book your free results call";
export const RESULTS_CALL_NOTE = "30 minutes. We walk through your score and what we would fix first.";
/** Shown after an answer of 2 or 3. Reproduce exactly. */
export const STRENGTH_REPLY = "That's a strength. Keep it.";

type Scored = { categoryName: string; rawScore: number; weight: number };

/** The three lowest-scoring categories, lowest first; a tie goes to the category that carries more weight. */
export function weakestAreas<T extends Scored>(scores: T[]): T[] {
  return [...scores].sort((a, b) => a.rawScore - b.rawScore || b.weight - a.weight).slice(0, 3);
}
