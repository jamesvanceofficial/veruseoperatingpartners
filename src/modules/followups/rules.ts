// Pure. When a step of a follow-up plan is due, and what it says about itself (Stage 70).
import { zonedParts } from "../automation/time";

const DAY = 86_400_000;
/** A step more than a day late is skipped, so turning a plan on or off never sends a backlog. */
export const GRACE = DAY;

export type Kind = "email" | "text";
export type PlanStep = { id: string; plan_id: string; day: number; kind: Kind; brief: string; template: 1 | 2 | 3 | null; removed_at: string | null };
export type MessageState = "writing" | "waiting" | "approved" | "sent" | "skipped";
export type Outcome = "replied" | "booked" | "other";

export const dueAt = (startsAt: string, day: number): number => Date.parse(startsAt) + day * DAY;
export const inHours = (at: Date, zone: string, from: number, until: number): boolean => {
  const { hour } = zonedParts(at, zone);
  return hour >= from && hour < until;
};

export type StepNow = "not_yet" | "due" | "too_late";
export const stepNow = (startsAt: string, day: number, now: number): StepNow => {
  const due = dueAt(startsAt, day);
  return now < due ? "not_yet" : now > due + GRACE ? "too_late" : "due";
};

export const KIND_LABELS: Record<Kind, string> = { email: "Email", text: "Text" };

/** Checks one step typed on the Follow-ups page. Returns clean values, or a sentence to show. */
export function parseStep(body: Record<string, unknown>): { ok: true; value: { day: number; kind: Kind; brief: string } } | { ok: false; error: string } {
  const day = body.day === "" || body.day === null || body.day === undefined ? NaN : Number(body.day);
  if (!Number.isInteger(day) || day < 0 || day > 730) return { ok: false, error: "The day must be a whole number from 0 to 730." };
  if (body.kind !== "email" && body.kind !== "text") return { ok: false, error: "Choose email or text." };
  const brief = typeof body.brief === "string" ? body.brief.replace(/\s+/g, " ").trim() : "";
  if (!brief || brief.length > 500) return { ok: false, error: "Say in 1 to 500 characters what this message should do." };
  return { ok: true, value: { day, kind: body.kind, brief } };
}
