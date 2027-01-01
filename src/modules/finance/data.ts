// Server-only. Loads everything Finance shows with the admin client: no login
// can read these tables. Every caller checks the person first: the owner for
// Finance itself, VERUS staff for the dashboard's totals.
import { NOT_LOADED } from "@/modules/marketingOps/names";
import { getNameFinder } from "@/modules/marketingOps/nameStore";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getMarketingSettings } from "@/modules/marketingOps/settings";
import { normalizeEmail } from "@/modules/automation/email";
import type { SyncedItem } from "@/modules/stripe/compute";
import { allRows } from "./rows";
import {
  costEntries, easternDay, lineFor, monthOf, nextOutsideDay, outsideEntries, outsideState, paidOutsideStripe, round2, stateOf, stripeEntries,
  type Cost, type Entry, type Line, type OutsideClient, type OutsideMonth, type Recurring, type ScheduleRow, type StripeRow,
} from "./rules";

type Sub = { id: string; stripe_subscription_id: string; stripe_customer_id: string; customer_name: string | null; customer_email: string | null; product_name: string; items: SyncedItem[]; mrr: number; status: string; is_product_plan: boolean; org_id: string | null; stripe_created_at: string; canceled_at: string | null; ended_at: string | null; next_invoice_date: string | null };
export type OtherRevenue = { id: string; received_on: string; description: string; amount: number; line_id: string; org_id: string | null; payment_method: string | null; notes: string | null };
export type MetaCampaign = { id: string; name: string; included: boolean; line_id: string | null; spend: number };
export type Finance = {
  today: string;
  lines: Line[];
  /** The line everything unclaimed belongs to. */
  clientsLine: Line;
  entries: Entry[];
  recurring: Recurring[];
  stripe: StripeRow[];
  schedule: ScheduleRow[];
  costs: Cost[];
  outside: OutsideClient[];
  months: OutsideMonth[];
  revenue: OtherRevenue[];
  campaigns: MetaCampaign[];
  metaConnected: boolean;
  names: { orgs: Map<string, string>; customers: Map<string, string> };
  lastSyncAt: string | null;
  dismissed: Set<string>;
};

const num = <T extends object>(rows: T[], ...keys: (keyof T)[]): T[] => rows.map((r) => ({ ...r, ...Object.fromEntries(keys.map((k) => [k, Number(r[k])])) }));

export async function loadFinance(admin: SupabaseClient, now = new Date()): Promise<Finance> {
  const [lines, stripeRaw, subs, scheduleRaw, costsRaw, outsideRaw, monthsRaw, revenueRaw, orgs, contacts, campaigns, ads, daily, dismissed, marketing, lastSync, findName] = await Promise.all([
    allRows<Line>(admin, "business_lines", "*", "created_at,id"),
    allRows<StripeRow>(admin, "stripe_payments", "*", "id"),
    allRows<Sub>(admin, "stripe_subscriptions", "id, stripe_subscription_id, stripe_customer_id, customer_name, customer_email, product_name, items, mrr, status, is_product_plan, org_id, stripe_created_at, canceled_at, ended_at, next_invoice_date", "id"),
    allRows<ScheduleRow & { proposal: { client_email: string | null } | null }>(admin, "client_payments", "id, org_id, amount, signed_at, due_date, paid_on, stripe_charge_id, ignored_charge_ids, proposal:proposals(client_email)", "id"),
    allRows<Cost>(admin, "finance_costs", "*", "id"),
    allRows<OutsideClient>(admin, "outside_clients", "*", "id"),
    allRows<OutsideMonth>(admin, "outside_client_months", "*", "month,outside_client_id"),
    allRows<OtherRevenue>(admin, "other_revenue", "*", "id"),
    allRows<{ id: string; name: string; is_demo: boolean }>(admin, "organizations", "id, name, is_demo", "id"),
    allRows<{ org_id: string; email: string | null }>(admin, "contacts", "id, org_id, email", "id"),
    allRows<Omit<MetaCampaign, "spend">>(admin, "meta_campaigns", "id, name, included, line_id", "id"),
    allRows<{ id: string; campaign_id: string }>(admin, "meta_ads", "id, campaign_id", "id"),
    allRows<{ ad_id: string; day: string; spend: number }>(admin, "meta_ad_daily", "ad_id, day, spend", "day,ad_id"),
    allRows<{ key: string }>(admin, "finance_dismissed_bills", "key", "key"),
    getMarketingSettings(admin),
    admin.from("stripe_sync_runs").select("finished_at").eq("status", "success").order("finished_at", { ascending: false }).limit(1).maybeSingle(),
    getNameFinder(admin),
  ]);
  if (lastSync.error) throw lastSync.error;
  const today = easternDay(now);
  const clientsLine = lines.find((l) => l.role === "clients");
  if (!clientsLine) throw new Error("The clients business line is missing.");

  // The made-up demo company never counts.
  const demo = new Set(orgs.filter((o) => o.is_demo).map((o) => o.id));
  const real = <T extends { org_id: string | null }>(rows: T[]) => rows.filter((r) => !r.org_id || !demo.has(r.org_id));
  const stripe = num(real(stripeRaw), "amount", "fee");
  const schedule = num(real(scheduleRaw), "amount");
  const costs = num(real(costsRaw), "amount");
  const outside = num(real(outsideRaw), "monthly_amount");
  const months = num(monthsRaw, "amount");
  const revenue = num(real(revenueRaw), "amount");

  const emails = new Map<string, Set<string>>();
  for (const c of [...contacts, ...scheduleRaw.map((s) => ({ org_id: s.org_id, email: s.proposal?.client_email ?? null }))]) if (c.email) emails.set(c.org_id, (emails.get(c.org_id) ?? new Set()).add(normalizeEmail(c.email)));

  const adCampaign = new Map(ads.map((a) => [a.id, a.campaign_id]));
  const spendOf = new Map<string, number>();
  const lineOfCampaign = new Map(campaigns.map((c) => [c.id, c.line_id ?? clientsLine.id]));
  const adEntries: Entry[] = daily.flatMap((d) => {
    const campaign = adCampaign.get(d.ad_id);
    const spend = Number(d.spend);
    if (!campaign || !spend) return [];
    spendOf.set(campaign, (spendOf.get(campaign) ?? 0) + spend);
    return [{ kind: "cost" as const, day: d.day, amount: spend, lineId: lineOfCampaign.get(campaign) ?? clientsLine.id, orgId: null, category: "advertising" as const }];
  });

  const entries: Entry[] = [
    ...stripeEntries(stripe),
    ...paidOutsideStripe(schedule, stripe, emails).map((s) => ({ kind: "in" as const, day: s.paid_on!, amount: s.amount, lineId: clientsLine.id, orgId: s.org_id })),
    ...outsideEntries(outside, months),
    ...revenue.map((r) => ({ kind: "in" as const, day: r.received_on, amount: r.amount, lineId: r.line_id, orgId: r.org_id })),
    ...costEntries(costs, today),
    ...adEntries,
  ];

  const recurring: Recurring[] = [
    ...real(subs).flatMap((s): Recurring[] => {
      const state = stateOf(s.status);
      if (!state) return [];
      const ended = s.ended_at ?? s.canceled_at;
      return [{
        id: s.id, source: "stripe", state, monthly: Number(s.mrr), lineId: lineFor({ productIds: (s.items ?? []).map((i) => i.product_id), isProductPlan: s.is_product_plan }, lines),
        orgId: s.org_id, customerId: s.stripe_customer_id, subscriptionId: s.stripe_subscription_id, name: s.customer_name ?? s.customer_email ?? s.stripe_customer_id, plan: s.product_name,
        startedOn: easternDay(s.stripe_created_at), endedOn: state === "cancelled" && ended ? easternDay(ended) : null, next: state !== "cancelled" && s.next_invoice_date ? easternDay(s.next_invoice_date) : null, method: "Stripe",
      }];
    }),
    ...outside.filter((c) => c.start_date <= today).map((c): Recurring => {
      const state = outsideState(c, months, today);
      return { id: c.id, source: "outside", state, monthly: c.monthly_amount, lineId: c.line_id, orgId: c.org_id, customerId: null, subscriptionId: null, name: orgs.find((o) => o.id === c.org_id)?.name ?? "Deleted business", plan: "Pays another way", startedOn: c.start_date, endedOn: state === "cancelled" ? c.end_date : null, next: state === "cancelled" ? null : nextOutsideDay(c, today), method: c.payment_method };
    }),
  ];

  const customers = new Map<string, string>();
  for (const r of stripe) if (r.customer_id) customers.set(r.customer_id, r.customer_name ?? r.customer_email ?? customers.get(r.customer_id) ?? r.customer_id);
  for (const s of subs) customers.set(s.stripe_customer_id, s.customer_name ?? s.customer_email ?? customers.get(s.stripe_customer_id) ?? "A Stripe customer with no email");

  return {
    today, lines, clientsLine, entries, recurring, stripe, schedule, costs, outside, months, revenue,
    campaigns: campaigns.filter((c) => c.included || spendOf.has(c.id)).map((c) => ({ ...c, name: findName("campaign", c.id) ?? (c.name === c.id ? NOT_LOADED : c.name), spend: spendOf.get(c.id) ?? 0 })),
    metaConnected: Boolean(marketing.meta_key_saved_at),
    names: { orgs: new Map(orgs.map((o) => [o.id, o.name])), customers },
    lastSyncAt: (lastSync.data?.finished_at as string | undefined) ?? null,
    dismissed: new Set(dismissed.map((d) => d.key)),
  };
}

export type MissedPayment = { id: string; orgId: string; name: string; month: string; amount: number };
/** Months marked missed, for the dashboard. */
export function missedPayments(f: Pick<Finance, "outside" | "months" | "names">): MissedPayment[] {
  return f.months.filter((m) => m.status === "missed").flatMap((m) => {
    const c = f.outside.find((x) => x.id === m.outside_client_id);
    return c ? [{ id: `${c.id}:${m.month}`, orgId: c.org_id, name: f.names.orgs.get(c.org_id) ?? "Deleted business", month: monthOf(m.month), amount: m.amount }] : [];
  });
}

/** What one business has paid, however it paid, latest first. The owner only. */
export const receivedFrom = (f: Finance, orgId: string) => f.entries.filter((e) => e.kind === "in" && e.orgId === orgId).map((e, i) => ({ id: String(i), day: e.day, amount: e.amount, how: e.customerId || e.subscriptionId ? "Stripe" : "Outside Stripe" })).sort((a, b) => b.day.localeCompare(a.day));
/** What each business pays a month right now, for the business list. Trials and past-due subscriptions are not in it. */
export function payingByBusiness(f: Finance): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of f.recurring) if (r.orgId && r.state === "paying") out.set(r.orgId, round2((out.get(r.orgId) ?? 0) + r.monthly));
  return out;
}

/** For Settings: the lines, and every Stripe product we know by name. The owner only. */
export async function listLines(admin: SupabaseClient): Promise<{ lines: Line[]; products: { id: string; name: string }[] }> {
  const [lines, subs] = await Promise.all([allRows<Line>(admin, "business_lines", "*", "created_at,id"), allRows<{ items: SyncedItem[] }>(admin, "stripe_subscriptions", "id, items", "id")]);
  const products = new Map(subs.flatMap((s) => (s.items ?? []).map((i) => [i.product_id, i.product_name] as const)));
  return { lines, products: [...products].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)) };
}
