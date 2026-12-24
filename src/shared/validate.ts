/**
 * Stage 55 — the checks every staff form's API route shares. A bad value
 * must come back as a plain sentence, never be saved as blank or reach the
 * database and come back as its error text.
 */
type Body = Record<string, unknown> | null | undefined;
type Rule =
  | { kind: "text"; label: string }
  | { kind: "number"; label: string; min?: number; max?: number; whole?: boolean; required?: boolean }
  | { kind: "date"; label: string; required?: boolean };

export const text = (label: string): Rule => ({ kind: "text", label });
export const amount = (label: string, o: { min?: number; max?: number; whole?: boolean; required?: boolean } = {}): Rule => ({ kind: "number", label, min: 0, ...o });
export const day = (label: string, o: { required?: boolean } = {}): Rule => ({ kind: "date", label, ...o });

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * The first problem in a submitted form, or null. Only fields present in the
 * body are checked, so a partial update passes. "text" fields can't be blank;
 * numbers and dates may be blank (that clears them) unless marked
 * required, but must be real.
 */
export function firstProblem(body: Body, rules: Record<string, Rule>): string | null {
  for (const [key, rule] of Object.entries(rules)) {
    const value = body?.[key];
    if (value === undefined) continue;
    if (rule.kind === "text") {
      if (typeof value !== "string" || !value.trim()) return `${rule.label} can't be blank.`;
      continue;
    }
    if (value === null || value === "") {
      if (rule.required) return `${rule.label} can't be blank.`;
      continue;
    }
    if (rule.kind === "date") {
      if (!isCalendarDate(value)) return `${rule.label} isn't a real date.`;
      continue;
    }
    const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
    if (!Number.isFinite(n)) return `${rule.label} has to be a number.`;
    if (rule.whole && !Number.isInteger(n)) return `${rule.label} has to be a whole number.`;
    if (rule.min !== undefined && n < rule.min) return rule.min === 0 ? `${rule.label} can't be negative.` : `${rule.label} can't be less than ${rule.min}.`;
    if (rule.max !== undefined && n > rule.max) return `${rule.label} can't be more than ${rule.max}.`;
  }
  return null;
}

/** Where to go after signing in. Only an address on this site: never another website, which would let a crafted login link send someone away. */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith("/") || /^\/[/\\]/.test(next) || /[\u0000-\u001f\\]/.test(next)) return "/dashboard";
  return next.startsWith("/login") ? "/dashboard" : next;
}
