// Server-only. Part of the hourly Stripe sync, GET only: every payment,
// refund, dispute and Stripe fee in the account's history, one row each.
// `toRows` is pure, so what Stripe sends and what is stored can be tested.
import type { SupabaseClient } from "@supabase/supabase-js";
import { stripeListAll } from "@/modules/stripe/client";
import { PRODUCT_PLAN_PRODUCT_IDS } from "@/modules/stripe/config";
import { matchCustomerToOrg } from "@/modules/stripe/match";
import { lineFor, type Line } from "./rules";
import { allRows } from "./rows";

export type Txn = {
  id: string;
  amount: number;
  fee: number;
  net: number;
  currency: string;
  created: number;
  reporting_category: string;
  description: string | null;
  source: {
    id: string;
    object: string;
    charge?: string | null;
    invoice?: string | null;
    customer?: string | null;
    description?: string | null;
    metadata?: Record<string, string> | null;
    billing_details?: { name: string | null; email: string | null } | null;
  } | null;
};
export type PaidInvoice = {
  id: string;
  amount_paid: number;
  currency: string;
  charge: string | null;
  customer: string | null;
  customer_name: string | null;
  customer_email: string | null;
  subscription: string | null;
  paid_out_of_band: boolean;
  status_transitions: { paid_at: number | null };
  lines: { data: { description: string | null; price: { product: string } | null }[] };
};
export type KnownSub = { stripe_subscription_id: string; stripe_customer_id: string; customer_name: string | null; customer_email: string | null; is_product_plan: boolean; org_id: string | null; product_name: string; items: { product_id: string }[] };
export type Known = { subs: KnownSub[]; contacts: { org_id: string; email: string | null }[]; orgs: { id: string; name: string }[]; lines: Line[] };

export type PaymentRow = {
  id: string;
  kind: "payment" | "refund" | "dispute" | "fee";
  occurred_at: string;
  amount: number;
  fee: number;
  net: number;
  currency: string;
  description: string | null;
  charge_id: string | null;
  invoice_id: string | null;
  subscription_id: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_email: string | null;
  product_ids: string[];
  is_product_plan: boolean;
  line_id: string;
  org_id: string | null;
};

/** Stripe's own reporting categories. Anything not here (payouts to the bank, transfers) isn't revenue or a cost. */
const KIND: Record<string, PaymentRow["kind"]> = {
  charge: "payment",
  refund: "refund",
  refund_failure: "refund",
  partial_capture_reversal: "refund",
  charge_failure: "refund",
  dispute: "dispute",
  dispute_reversal: "dispute",
  fee: "fee",
  network_cost: "fee",
  tax: "fee",
};
const dollars = (cents: number) => Math.round(cents) / 100;
const iso = (sec: number) => new Date(sec * 1000).toISOString();

export function toRows(txns: Txn[], invoices: PaidInvoice[], known: Known): PaymentRow[] {
  const invoiceById = new Map(invoices.map((i) => [i.id, i]));
  const subById = new Map(known.subs.map((s) => [s.stripe_subscription_id, s]));

  function who(p: { customer: string | null; subscription: string | null; name: string | null; email: string | null; productIds: string[] }) {
    const own = p.subscription ? subById.get(p.subscription) : undefined;
    const theirs = known.subs.filter((s) => s.stripe_customer_id === p.customer);
    const productIds = p.productIds.length ? p.productIds : (own?.items ?? []).map((i) => i.product_id);
    // The invoice's own products decide; without any, the subscription does, then everything else this customer has.
    const isProductPlan = productIds.length ? productIds.every((id) => PRODUCT_PLAN_PRODUCT_IDS.has(id)) : own ? own.is_product_plan : theirs.length > 0 && theirs.every((s) => s.is_product_plan);
    const name = p.name ?? own?.customer_name ?? theirs[0]?.customer_name ?? null;
    const email = p.email ?? own?.customer_email ?? theirs[0]?.customer_email ?? null;
    // A self-serve subscriber is a person, never one of our businesses.
    const orgId = isProductPlan ? null : (own?.org_id ?? theirs.find((s) => s.org_id)?.org_id ?? matchCustomerToOrg({ email, name }, known.contacts, known.orgs)?.orgId ?? null);
    return { subscription_id: p.subscription, customer_id: p.customer, customer_name: name, customer_email: email, product_ids: productIds, is_product_plan: isProductPlan, org_id: orgId, line_id: lineFor({ productIds, isProductPlan }, known.lines), product: own?.product_name ?? null };
  }
  const invoiceProducts = (i: PaidInvoice) => [...new Set(i.lines.data.flatMap((l) => (l.price ? [l.price.product] : [])))];

  const payments = new Map<string, PaymentRow>();
  for (const t of txns) {
    if (KIND[t.reporting_category] !== "payment" || !t.source) continue;
    const invoice = t.source.invoice ? invoiceById.get(t.source.invoice) : undefined;
    const { product, ...about } = who({
      customer: t.source.customer ?? invoice?.customer ?? null,
      subscription: invoice?.subscription ?? t.source.metadata?.verus_subscription ?? null,
      name: invoice?.customer_name ?? t.source.billing_details?.name ?? null,
      email: invoice?.customer_email ?? t.source.billing_details?.email ?? null,
      productIds: invoice ? invoiceProducts(invoice) : [],
    });
    payments.set(t.source.id, {
      id: t.id,
      kind: "payment",
      // The moment the invoice was paid, so a month here is the same month Stripe puts the invoice in.
      occurred_at: iso(invoice?.status_transitions.paid_at ?? t.created),
      amount: dollars(t.amount),
      fee: dollars(t.fee),
      net: dollars(t.net),
      currency: t.currency,
      description: product ?? invoice?.lines.data[0]?.description ?? t.description,
      charge_id: t.source.id,
      invoice_id: invoice?.id ?? t.source.invoice ?? null,
      ...about,
    });
  }

  const rows = [...payments.values()];
  for (const t of txns) {
    const kind = KIND[t.reporting_category];
    if (!kind || kind === "payment") continue;
    if (kind === "fee") {
      // Stripe bills the account itself, not a customer: it goes with the clients line.
      rows.push({ id: t.id, kind, occurred_at: iso(t.created), amount: 0, fee: dollars(t.fee - t.amount), net: dollars(t.net), currency: t.currency, description: t.description, charge_id: null, invoice_id: null, subscription_id: null, customer_id: null, customer_name: null, customer_email: null, product_ids: [], is_product_plan: false, org_id: null, line_id: lineFor({ productIds: [], isProductPlan: false }, known.lines) });
      continue;
    }
    // Money going back belongs to whoever had paid it.
    const original = t.source?.charge ? payments.get(t.source.charge) : t.source ? payments.get(t.source.id) : undefined;
    const base = original ?? { charge_id: t.source?.charge ?? null, invoice_id: null, subscription_id: null, customer_id: null, customer_name: null, customer_email: null, product_ids: [], is_product_plan: false, org_id: null, line_id: lineFor({ productIds: [], isProductPlan: false }, known.lines) };
    rows.push({ ...base, id: t.id, kind, occurred_at: iso(t.created), amount: dollars(t.amount), fee: dollars(t.fee), net: dollars(t.net), currency: t.currency, description: t.description });
  }

  // Marked as paid in Stripe without going through Stripe: real money, no fee, no charge.
  for (const i of invoices) {
    if (!i.paid_out_of_band || !i.amount_paid || i.charge || !i.status_transitions.paid_at) continue;
    const { product, ...about } = who({ customer: i.customer, subscription: i.subscription, name: i.customer_name, email: i.customer_email, productIds: invoiceProducts(i) });
    rows.push({ id: i.id, kind: "payment", occurred_at: iso(i.status_transitions.paid_at), amount: dollars(i.amount_paid), fee: 0, net: dollars(i.amount_paid), currency: i.currency, description: product ?? i.lines.data[0]?.description ?? null, charge_id: null, invoice_id: i.id, ...about });
  }
  return rows;
}

const fromStripe = async (): Promise<{ txns: Txn[]; invoices: PaidInvoice[] }> => {
  const [txns, invoices] = await Promise.all([stripeListAll<Txn>("balance_transactions", { expand: ["data.source"] }), stripeListAll<PaidInvoice>("invoices", { status: "paid" })]);
  return { txns, invoices };
};

/** Reads the whole history each time: a refund or a newly linked business then corrects itself. Safe to repeat. */
export async function importStripePayments(admin: SupabaseClient, read = fromStripe): Promise<number> {
  const [{ txns, invoices }, subs, contacts, orgs, lines] = await Promise.all([
    read(),
    allRows<KnownSub>(admin, "stripe_subscriptions", "stripe_subscription_id, stripe_customer_id, customer_name, customer_email, is_product_plan, org_id, product_name, items", "stripe_subscription_id"),
    allRows<{ org_id: string; email: string | null }>(admin, "contacts", "id, org_id, email", "id"),
    allRows<{ id: string; name: string }>(admin, "organizations", "id, name", "id"),
    allRows<Line>(admin, "business_lines", "*", "created_at,id"),
  ]);
  const syncedAt = new Date().toISOString();
  const rows = toRows(txns, invoices, { subs, contacts, orgs, lines }).map((r) => ({ ...r, synced_at: syncedAt }));
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from("stripe_payments").upsert(rows.slice(i, i + 500), { onConflict: "id" });
    if (error) throw error;
  }
  return rows.length;
}
