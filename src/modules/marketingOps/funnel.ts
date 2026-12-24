// Pure. Counting the free assessment funnel. One person counts once per step.
import { weakestAreas } from "../assessments/freeAssessment";
import type { MarketingReport, ReportPerson, Step } from "./types";

export const FUNNEL_STEPS: { step: Step; label: string }[] = [
  { step: "landing_viewed", label: "Landing viewed" },
  { step: "form_submitted", label: "Form submitted" },
  { step: "assessment_started", label: "Assessment started" },
  { step: "assessment_finished", label: "Assessment finished" },
  { step: "result_viewed", label: "Result viewed" },
  { step: "booking_clicked", label: "Booking clicked" },
  { step: "call_booked", label: "Call booked" },
  { step: "call_held", label: "Call held" },
  { step: "proposal_created", label: "Proposal" },
  { step: "client_won", label: "Client" },
];
export const QUESTION_COUNT = 20;

export type StepCounts = Partial<Record<Step, number>>;

export function countSteps(report: Pick<MarketingReport, "visitors" | "people">): StepCounts {
  const who = new Map<Step, Set<string>>();
  for (const p of report.people) {
    for (const step of Object.keys(p.steps) as Step[]) {
      if (step === "landing_viewed") continue; // counted from `visitors`, which holds every one of them
      if (!who.has(step)) who.set(step, new Set());
      who.get(step)!.add(p.id);
    }
  }
  const out: StepCounts = { landing_viewed: report.visitors.reduce((s, v) => s + Number(v.n), 0) };
  for (const [step, ids] of who) out[step] = ids.size;
  return out;
}

export type FunnelRow = { step: Step; label: string; count: number; rate: number | null; lost: number | null };

export function funnelRows(counts: StepCounts): FunnelRow[] {
  return FUNNEL_STEPS.map(({ step, label }, i) => {
    const count = counts[step] ?? 0;
    const before = i === 0 ? null : (counts[FUNNEL_STEPS[i - 1].step] ?? 0);
    return { step, label, count, rate: before ? count / before : null, lost: before === null ? null : Math.max(0, before - count) };
  });
}

export type QuestionRow = { number: number; reached: number; quit: number; answers: [number, number, number, number]; notApplicable: number };

/** How far each person got. Reaching question 5 means having answered question 4. */
export function questionRows(people: Pick<ReportPerson, "id" | "steps" | "answers">[], count = QUESTION_COUNT): QuestionRow[] {
  const rows: QuestionRow[] = Array.from({ length: count }, (_, i) => ({ number: i + 1, reached: 0, quit: 0, answers: [0, 0, 0, 0], notApplicable: 0 }));
  const seen = new Set<string>();
  for (const p of people) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const answered = new Map(p.answers.filter(([n]) => n >= 1 && n <= count));
    for (const [n, value] of answered) {
      if (value === null) rows[n - 1].notApplicable++;
      else rows[n - 1].answers[value]++;
    }
    const finished = Boolean(p.steps.assessment_finished);
    if (!finished && !p.steps.assessment_started && answered.size === 0) continue;
    const last = finished ? count : Math.max(0, ...answered.keys());
    for (let n = 1; n <= Math.min(count, last + 1); n++) rows[n - 1].reached++;
    if (!finished) rows[Math.min(count, last + 1) - 1].quit++;
  }
  return rows;
}

export type ResultStats = { finished: number; average: number | null; bands: { band: string; count: number }[]; weakest: { category: string; count: number }[] };

export function resultStats(people: ReportPerson[], bandOrder: string[]): ResultStats {
  const done = [...new Map(people.map((p) => [p.id, p])).values()].filter((p) => p.steps.assessment_finished);
  const scores = done.map((p) => p.score).filter((s): s is number => s !== null);
  const weakest = new Map<string, number>();
  for (const p of done) for (const c of weakestAreas(p.categories)) weakest.set(c.categoryName, (weakest.get(c.categoryName) ?? 0) + 1);
  return {
    finished: done.length,
    average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    bands: bandOrder.map((band) => ({ band, count: done.filter((p) => p.band === band).length })),
    weakest: [...weakest].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category)),
  };
}
