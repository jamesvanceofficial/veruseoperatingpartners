// Pure. The payment plan on a proposal (Stage 60): how the build price splits,
// when each part is due, and which email a payment is due. Shared by the edit
// form, the document, the schedule made on acceptance and the background job.
import type { AutomationSettings } from "@/modules/automation/settings";
import type { PaymentTerms } from "./types";

export const PLAN_DEFAULTS = { terms: "deposit_payments" as PaymentTerms, percent: 25, count: 3 };
export const PERCENT_RANGE = { min: 1, max: 90 };
export const COUNT_RANGE = { min: 1, max: 24 };

export type Plan = { terms: PaymentTerms; percent: number; count: number };
export type PlanLine = { number: number; label: string; amount: number };

export const planOf = (p: { payment_terms: PaymentTerms; deposit_percent: number | null; payment_count: number | null }): Plan => ({
  terms: p.payment_terms,
  percent: p.deposit_percent ?? PLAN_DEFAULTS.percent,
  count: p.payment_count ?? PLAN_DEFAULTS.count,
});

const cents = (n: number) => Math.round(n * 100);

/** Whole dollars, with whatever is left over in the last payment, so the lines always add up to the price. */
export function planLines(price: number | null, plan: Plan): PlanLine[] {
  if (price === null || !(price > 0)) return [];
  const total = cents(price);
  if (plan.terms === "paid_in_full") return [{ number: 0, label: "Full payment", amount: price }];
  if (plan.terms === "half_upfront") {
    const half = Math.round(total / 2);
    return [{ number: 0, label: "First half", amount: half / 100 }, { number: 1, label: "Balance", amount: (total - half) / 100 }];
  }
  const deposit = Math.min(Math.round((price * plan.percent) / 100) * 100, total);
  const rest = total - deposit;
  const each = Math.floor(rest / plan.count / 100) * 100;
  const lines = [{ number: 0, label: "Deposit", amount: deposit / 100 }];
  for (let n = 1; n <= plan.count; n++) lines.push({ number: n, label: `Payment ${n} of ${plan.count}`, amount: (n === plan.count ? rest - each * (plan.count - 1) : each) / 100 });
  return lines.filter((l) => l.amount > 0);
}

/** The same day n months later, or that month's last day when it is shorter: January 31 gives February 28, then March 31. */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

/** The date a line is due once signed on `signedDay`. Null for "Half up front", which follows the build, not the calendar. */
export function dueDateFor(terms: PaymentTerms, number: number, signedDay: string): string | null {
  return terms === "half_upfront" ? null : number === 0 ? signedDay : addMonths(signedDay, number);
}

/** When a line is due, in words: before signing, and always for "Half up front". */
export function dueWords(terms: PaymentTerms, number: number): string {
  if (terms === "half_upfront") return number === 0 ? "At kickoff" : "On completion";
  return number === 0 ? "At signing" : `${number} month${number === 1 ? "" : "s"} after signing`;
}

export const payButtonLabel = (terms: PaymentTerms) => (terms === "paid_in_full" ? "Make your payment" : "Pay deposit");

const DAY = 86_400_000;
const daysUntil = (due: string, today: string) => Math.round((Date.parse(due) - Date.parse(today)) / DAY);

export type PaymentStep = "payment_reminder_before" | "payment_reminder_due" | "staff_payment_overdue";

/**
 * The email an unpaid payment is due today, if any. The one due at signing
 * gets no client reminder: their confirmation already asks for it that day.
 * A reminder missed on its day is still true until the payment is due, so it
 * goes out late rather than never.
 */
export function paymentStepsDue(p: { number: number; due_date: string | null; paid_on: string | null }, s: Pick<AutomationSettings, "payment_reminders_enabled" | "payment_reminder_days" | "payment_overdue_days">, today: string): PaymentStep[] {
  if (!s.payment_reminders_enabled || p.paid_on || !p.due_date) return [];
  const away = daysUntil(p.due_date, today);
  if (away <= -s.payment_overdue_days) return ["staff_payment_overdue"];
  if (p.number === 0) return [];
  if (away === 0) return ["payment_reminder_due"];
  return away > 0 && away <= s.payment_reminder_days ? ["payment_reminder_before"] : [];
}

export type PaymentState = "paid" | "overdue" | "soon" | "later";
/** How a payment stands today. "soon" is the next 7 days, today included. */
export function paymentState(p: { due_date: string | null; paid_on: string | null }, today: string): PaymentState {
  if (p.paid_on) return "paid";
  if (!p.due_date) return "later";
  const away = daysUntil(p.due_date, today);
  return away < 0 ? "overdue" : away <= 7 ? "soon" : "later";
}

// ---------- matching what Stripe received ----------

export type StripePayment = { id: string; emails: string[]; cents: number; at: number };
export type OwedPayment = { id: string; org_id: string; number: number; amount: number; signed_at: string; paid_on: string | null; marked_at: string | null; stripe_charge_id: string | null; ignored_charge_ids: string[] };
export type PaymentMatch = { paymentId: string; chargeId: string; at: number; alreadyPaid: boolean };

/**
 * Which scheduled payment each successful Stripe payment settles: same email
 * as a contact of that company, same amount to the cent, made after signing.
 * One Stripe payment settles one scheduled payment, the earliest. When staff
 * marked a payment paid by hand first, the Stripe payment they had seen is
 * attached to that one, so it can't also settle the next month's. Two
 * companies that could both claim it: left for a person.
 */
export function matchStripePayments(charges: StripePayment[], owed: OwedPayment[], emailsOf: Map<string, Set<string>>): PaymentMatch[] {
  const used = new Set(owed.flatMap((p) => [...(p.stripe_charge_id ? [p.stripe_charge_id] : []), ...p.ignored_charge_ids]));
  const taken = new Set(owed.filter((p) => p.stripe_charge_id).map((p) => p.id));
  const matches: PaymentMatch[] = [];
  for (const c of [...charges].sort((a, b) => a.at - b.at)) {
    if (used.has(c.id)) continue;
    const fits = owed.filter(
      (p) => !taken.has(p.id) && cents(Number(p.amount)) === c.cents && c.emails.some((e) => emailsOf.get(p.org_id)?.has(e)) && c.at >= Date.parse(p.signed_at) && (!p.paid_on || c.at <= Date.parse(p.marked_at ?? ""))
    );
    if (!fits.length || new Set(fits.map((p) => p.org_id)).size > 1) continue;
    const [best] = fits.sort((a, b) => Number(Boolean(b.paid_on)) - Number(Boolean(a.paid_on)) || Date.parse(a.signed_at) - Date.parse(b.signed_at) || a.number - b.number);
    used.add(c.id);
    taken.add(best.id);
    matches.push({ paymentId: best.id, chargeId: c.id, at: c.at, alreadyPaid: Boolean(best.paid_on) });
  }
  return matches;
}
