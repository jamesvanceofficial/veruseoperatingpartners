// Pure. How Finance counts (Stage 65). Every movement of money becomes one
// Entry with a day and a business line; every total on every screen is a sum
// of entries. Months are Eastern time, whatever the booking time zone is.
import { dateIn } from "../automation/time";

export const EASTERN = "America/New_York";
export const easternDay = (at: string | Date): string => dateIn(typeof at === "string" ? new Date(at) : at, EASTERN);
export const monthOf = (day: string): string => day.slice(0, 7);
export const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

export type Line = { id: string; name: string; role: "clients" | "product_plans" | null; stripe_product_ids: string[]; archived_at: string | null };

/** The one line an amount from Stripe belongs to: a line that lists one of its products, else by the product-plan flag. */
export function lineFor(p: { productIds: string[]; isProductPlan: boolean }, lines: Line[]): string {
  const named = lines.find((l) => !l.archived_at && l.stripe_product_ids.some((id) => p.productIds.includes(id)));
  const line = named ?? lines.find((l) => l.role === (p.isProductPlan ? "product_plans" : "clients"));
  if (!line) throw new Error("The two starting business lines are missing.");
  return line.id;
}

// ---------- entries ----------

export type Entry = { kind: "in" | "cost"; day: string; amount: number; lineId: string; orgId: string | null; customerId?: string | null; subscriptionId?: string | null; /** Money that comes back every month: a subscription, or a client who pays monthly another way. Everything else is one-time or plan money. */ monthly?: boolean; category?: CostCategory };

export const COST_CATEGORIES = ["software_hosting", "advertising", "contractors", "data_lists", "payment_fees", "other"] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export const CATEGORY_LABELS: Record<CostCategory, string> = {
  software_hosting: "Software and hosting",
  advertising: "Advertising",
  contractors: "Contractors and assistants",
  data_lists: "Data and lists",
  payment_fees: "Payment fees",
  other: "Other",
};
export type Repeats = "monthly" | "yearly" | "once";
export const REPEAT_LABELS: Record<Repeats, string> = { monthly: "Every month", yearly: "Every year", once: "One time" };

export type StripeRow = {
  id: string;
  kind: "payment" | "refund" | "dispute" | "fee";
  occurred_at: string;
  amount: number;
  fee: number;
  line_id: string;
  org_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_email: string | null;
  subscription_id: string | null;
  charge_id: string | null;
  invoice_id: string | null;
  description: string | null;
};

/** What came in or went back out, and what Stripe kept, as two separate entries. */
export function stripeEntries(rows: StripeRow[]): Entry[] {
  return rows.flatMap((r) => {
    const common = { day: easternDay(r.occurred_at), lineId: r.line_id, orgId: r.org_id, customerId: r.customer_id, subscriptionId: r.subscription_id, monthly: Boolean(r.subscription_id) };
    return [...(r.amount ? [{ ...common, kind: "in" as const, amount: r.amount }] : []), ...(r.fee ? [{ ...common, kind: "cost" as const, amount: r.fee, category: "payment_fees" as const }] : [])];
  });
}

const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();
const pad = (n: number) => String(n).padStart(2, "0");

/** The same day every month (or year) from `start`, up to `end` or `today`, whichever is first. The 31st is the last day of a shorter month. */
export function repeatDays(start: string, end: string | null, repeats: Repeats, today: string): string[] {
  const until = end && end < today ? end : today;
  if (repeats === "once") return start <= until ? [start] : [];
  const [y, m, d] = start.split("-").map(Number);
  const out: string[] = [];
  for (let i = 0; ; i++) {
    const n = m - 1 + (repeats === "monthly" ? i : i * 12);
    const year = y + Math.floor(n / 12);
    const month = (n % 12) + 1;
    const day = `${year}-${pad(month)}-${pad(Math.min(d, daysIn(year, month)))}`;
    if (day > until) return out;
    out.push(day);
  }
}

export type Cost = { id: string; name: string; category: CostCategory; amount: number; repeats: Repeats; start_date: string; end_date: string | null; line_id: string; org_id: string | null; notes: string | null };

/** A bill counts on the day it is due, never before: this month holds only what has come up so far. */
export const costEntries = (costs: Cost[], today: string): Entry[] =>
  costs.flatMap((c) => repeatDays(c.start_date, c.end_date, c.repeats, today).map((day) => ({ kind: "cost" as const, day, amount: c.amount, lineId: c.line_id, orgId: c.org_id, category: c.category })));

// ---------- build payments: the schedule and Stripe, never both ----------

export type ScheduleRow = { id: string; org_id: string; amount: number; signed_at: string; due_date: string | null; paid_on: string | null; stripe_charge_id: string | null; ignored_charge_ids: string[] };
const DAY = 86_400_000;

/**
 * The scheduled build payments that were paid some other way than Stripe. One
 * settled by Stripe is already in the Stripe rows. One marked paid by hand is
 * left out when Stripe holds the same amount from the same company within 31
 * days of that date: each Stripe payment can stand for one scheduled payment.
 */
export function paidOutsideStripe<S extends ScheduleRow>(schedule: S[], stripe: StripeRow[], emailsOf: Map<string, Set<string>>): S[] {
  const used = new Set(schedule.flatMap((s) => (s.stripe_charge_id ? [s.stripe_charge_id] : [])));
  const out: S[] = [];
  for (const s of [...schedule].sort((a, b) => (a.paid_on ?? "").localeCompare(b.paid_on ?? ""))) {
    if (!s.paid_on || s.stripe_charge_id) continue;
    const same = stripe.find(
      (r) =>
        r.kind === "payment" && r.charge_id && !used.has(r.charge_id) && !s.ignored_charge_ids.includes(r.charge_id) &&
        round2(r.amount) === round2(s.amount) &&
        (r.org_id === s.org_id || Boolean(r.customer_email && emailsOf.get(s.org_id)?.has(r.customer_email.toLowerCase()))) &&
        r.occurred_at >= new Date(s.signed_at).toISOString() &&
        Math.abs(Date.parse(easternDay(r.occurred_at)) - Date.parse(s.paid_on!)) <= 31 * DAY
    );
    if (same) used.add(same.charge_id!);
    else out.push(s);
  }
  return out;
}

// ---------- clients who pay another way ----------

export type OutsideClient = { id: string; org_id: string; line_id: string; monthly_amount: number; start_date: string; end_date: string | null; payment_method: string; notes: string | null };
export type OutsideMonth = { outside_client_id: string; month: string; status: "received" | "missed"; amount: number; received_on: string | null };
export type DueMonth = { month: string; due: string; mark: OutsideMonth | null };

/** Every month whose payment day has come, newest first, with what was marked. */
export function dueMonths(c: OutsideClient, marks: OutsideMonth[], today: string): DueMonth[] {
  return repeatDays(c.start_date, c.end_date, "monthly", today)
    .map((due) => ({ month: monthOf(due), due, mark: marks.find((m) => m.outside_client_id === c.id && monthOf(m.month) === monthOf(due)) ?? null }))
    .reverse();
}

export const nextOutsideDay = (c: OutsideClient, today: string): string | null => {
  const soon = new Date(Date.parse(today) + 32 * DAY).toISOString().slice(0, 10);
  return repeatDays(c.start_date, c.end_date, "monthly", c.start_date > soon ? c.start_date : soon).find((d) => d > today) ?? null;
};

export const outsideEntries = (clients: OutsideClient[], marks: OutsideMonth[]): Entry[] =>
  marks.flatMap((m) => {
    const c = clients.find((x) => x.id === m.outside_client_id);
    return c && m.status === "received" && m.received_on ? [{ kind: "in" as const, day: m.received_on, amount: m.amount, lineId: c.line_id, orgId: c.org_id, monthly: true }] : [];
  });

/** Ended, or a month was marked missed and not received since, or paying. */
export function outsideState(c: OutsideClient, marks: OutsideMonth[], today: string): State {
  if (c.end_date && c.end_date < today) return "cancelled";
  return marks.some((m) => m.outside_client_id === c.id && m.status === "missed") ? "past_due" : "paying";
}

// ---------- recurring revenue: three numbers, never one ----------

export type State = "paying" | "trial" | "past_due" | "cancelled";
export const STATE_LABELS: Record<State, string> = { paying: "Paying", trial: "In trial", past_due: "Past due", cancelled: "Cancelled" };

/** null: it never started (a first payment that didn't go through), so it counts nowhere. */
export function stateOf(stripeStatus: string): State | null {
  if (stripeStatus === "active") return "paying";
  if (stripeStatus === "trialing") return "trial";
  if (stripeStatus === "past_due" || stripeStatus === "unpaid") return "past_due";
  if (stripeStatus === "canceled" || stripeStatus === "paused") return "cancelled";
  return null;
}

export type Recurring = { id: string; source: "stripe" | "outside"; state: State; monthly: number; lineId: string; orgId: string | null; customerId: string | null; subscriptionId: string | null; name: string; plan: string; startedOn: string; endedOn: string | null; next: string | null; method: string };
export type Split = Record<"paying" | "trial" | "past_due", { monthly: number; count: number }>;

export function splitRecurring(all: Recurring[], lineId: string | null = null): Split {
  const of = (state: State) => {
    const rows = all.filter((r) => r.state === state && (!lineId || r.lineId === lineId));
    return { monthly: round2(rows.reduce((n, r) => n + r.monthly, 0)), count: rows.length };
  };
  return { paying: of("paying"), trial: of("trial"), past_due: of("past_due") };
}

// ---------- months ----------

export type Totals = { received: number; costs: number; profit: number; /** Percent. null: nothing came in, so there is no margin. */ margin: number | null };

export function totalsOf(entries: Entry[]): Totals {
  const sum = (kind: Entry["kind"]) => round2(entries.filter((e) => e.kind === kind).reduce((n, e) => n + e.amount, 0));
  const received = sum("in");
  const costs = sum("cost");
  const profit = round2(received - costs);
  return { received, costs, profit, margin: received > 0 ? Math.round((profit / received) * 1000) / 10 : null };
}
/** What came in during a month, monthly money apart from one-time and plan money (Stage 70). Refunds count against the kind they gave back. */
export function receivedSplit(entries: Entry[], month: string, lineId: string | null = null): { monthly: number; other: number } {
  const mine = entries.filter((e) => e.kind === "in" && monthOf(e.day) === month && (!lineId || e.lineId === lineId));
  const sum = (monthly: boolean) => round2(mine.filter((e) => Boolean(e.monthly) === monthly).reduce((n, e) => n + e.amount, 0));
  return { monthly: sum(true), other: sum(false) };
}
export const monthTotals = (entries: Entry[], month: string, lineId: string | null = null): Totals => totalsOf(entries.filter((e) => monthOf(e.day) === month && (!lineId || e.lineId === lineId)));

/** `count` months ending with today's, oldest first. */
export function lastMonths(today: string, count: number): string[] {
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: count }, (_, i) => new Date(Date.UTC(y, m - count + i, 1)).toISOString().slice(0, 7));
}
export const monthLabel = (month: string, style: "long" | "short" = "long"): string => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: style, year: "numeric" }).format(new Date(`${month}-01T00:00:00Z`));

export type Change = { started: number; cancelled: number; net: number };
/** Subscriptions that began and ended in a month. Trials count as begun: they are subscriptions, just not paid yet. */
export function changeIn(all: Recurring[], month: string, lineId: string | null = null): Change {
  const rows = all.filter((r) => !lineId || r.lineId === lineId);
  const started = rows.filter((r) => monthOf(r.startedOn) === month).length;
  const cancelled = rows.filter((r) => r.state === "cancelled" && r.endedOn && monthOf(r.endedOn) === month).length;
  return { started, cancelled, net: started - cancelled };
}

// ---------- one row per client ----------

export type ClientRow = { id: string; name: string; orgId: string | null; monthly: number | null; since: string | null; next: string | null; total: number; state: State | null; methods: string[]; costs: number; profit: number };
export type ClientFacts = { recurring: Recurring[]; entries: Entry[]; schedule: ScheduleRow[]; names: { orgs: Map<string, string>; customers: Map<string, string> }; today: string };

/** One row per business, or per Stripe customer when no business is linked. Paid work without a subscription has no state. */
export function clientRows(f: ClientFacts, lineId: string): ClientRow[] {
  const orgOf = new Map<string, string>();
  for (const r of [...f.recurring, ...f.entries]) if (r.orgId && r.customerId) orgOf.set(r.customerId, r.orgId);
  const keyOf = (r: { orgId: string | null; customerId?: string | null }) => r.orgId ?? (r.customerId ? (orgOf.get(r.customerId) ?? r.customerId) : null);
  const recurring = f.recurring.filter((r) => r.lineId === lineId);
  const entries = f.entries.filter((e) => e.lineId === lineId);
  const schedule = f.schedule;
  const keys = new Set([...recurring.map(keyOf), ...entries.filter((e) => e.kind === "in").map(keyOf)].filter((k): k is string => Boolean(k)));
  return [...keys]
    .map((key): ClientRow => {
      const subs = recurring.filter((r) => keyOf(r) === key);
      const mine = entries.filter((e) => keyOf(e) === key);
      const { received, costs, profit } = totalsOf(mine);
      const owed = schedule.filter((s) => s.org_id === key && !s.paid_on && s.due_date);
      const live = subs.filter((s) => s.state !== "cancelled");
      const late = owed.some((s) => s.due_date! < f.today);
      const state = late || live.some((s) => s.state === "past_due") ? "past_due" : live.some((s) => s.state === "paying") ? "paying" : live.length ? "trial" : subs.length ? "cancelled" : null;
      const days = mine.filter((e) => e.kind === "in" && e.amount > 0).map((e) => e.day).sort();
      const next = [...live.map((s) => s.next), ...owed.map((s) => s.due_date)].filter((d): d is string => Boolean(d)).sort()[0] ?? null;
      const org = f.names.orgs.has(key) ? key : null;
      const methods = [...new Set([...subs.map((s) => s.method), ...(mine.some((e) => e.kind === "in" && e.customerId) ? ["Stripe"] : [])])];
      return { id: key, orgId: org, name: f.names.orgs.get(key) ?? f.names.customers.get(key) ?? "Unknown customer", monthly: live.length ? round2(live.reduce((n, s) => n + s.monthly, 0)) : null, since: days[0] ?? null, next, total: received, state, methods, costs, profit };
    })
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

// ---------- CSV ----------

export type Cell = string | number | null;
/** Text that a spreadsheet would run as a formula gets a quote in front; numbers stay numbers. */
export function toCsv(rows: Cell[][]): string {
  const cell = (v: Cell) => {
    if (v === null) return "";
    if (typeof v === "number") return String(v);
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n");
}

// ---------- bills to add ----------

/** Names only. An amount is never suggested. */
export const COMMON_BILLS: { key: string; name: string; category: CostCategory }[] = [
  { key: "hosting", name: "Server and website hosting", category: "software_hosting" },
  { key: "domains", name: "Domain names", category: "software_hosting" },
  { key: "database", name: "Database", category: "software_hosting" },
  { key: "email", name: "Email and email sending", category: "software_hosting" },
  { key: "ai", name: "AI tools", category: "software_hosting" },
  { key: "phone", name: "Phone and internet", category: "other" },
  { key: "contractors", name: "Contractors and virtual assistants", category: "contractors" },
  { key: "data", name: "Data feeds and contact lists", category: "data_lists" },
  { key: "accounting", name: "Bookkeeping and taxes", category: "other" },
  { key: "insurance", name: "Insurance", category: "other" },
];
