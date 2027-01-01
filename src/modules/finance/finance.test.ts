// Stage 65: how money is counted, imported and kept to the owner.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { navFor } from "@/shared/nav";
import { testDb } from "@/shared/testDb";
import { createItem, deleteItem, FinanceError } from "./actions";
import { missedPayments } from "./data";
import { importStripePayments, toRows, type Known, type PaidInvoice, type Txn } from "./importStripe";
import {
  changeIn, clientRows, costEntries, dueMonths, easternDay, lastMonths, lineFor, monthOf, monthTotals, outsideEntries, outsideState, paidOutsideStripe, repeatDays, splitRecurring, stateOf, stripeEntries, toCsv, totalsOf,
  type Cost, type Entry, type Line, type OutsideClient, type OutsideMonth, type Recurring, type ScheduleRow, type StripeRow,
} from "./rules";

const VOP: Line = { id: "vop", name: "VERUS Operating Partners", role: "clients", stripe_product_ids: [], archived_at: null };
const VT: Line = { id: "vt", name: "Verus Trading", role: "product_plans", stripe_product_ids: [], archived_at: null };
const EXTRA: Line = { id: "extra", name: "Extra", role: null, stripe_product_ids: ["prod_extra"], archived_at: null };
const LINES = [VOP, VT, EXTRA];
const sec = (iso: string) => Date.parse(iso) / 1000;

test("business line: the flag decides, a line that lists the product comes first", () => {
  assert.equal(lineFor({ productIds: ["prod_a"], isProductPlan: false }, LINES), "vop");
  assert.equal(lineFor({ productIds: ["prod_a"], isProductPlan: true }, LINES), "vt");
  assert.equal(lineFor({ productIds: ["prod_extra"], isProductPlan: true }, LINES), "extra");
  assert.equal(lineFor({ productIds: ["prod_extra"], isProductPlan: true }, [VOP, VT, { ...EXTRA, archived_at: "2026-01-01" }]), "vt");
  assert.throws(() => lineFor({ productIds: [], isProductPlan: true }, [VOP]));
});

const txn = (t: Partial<Txn> & Pick<Txn, "id" | "reporting_category">): Txn => ({ amount: 0, fee: 0, net: 0, currency: "usd", created: sec("2026-11-10T12:00:00Z"), description: null, source: null, ...t });
const invoice = (i: Partial<PaidInvoice> & { id: string }): PaidInvoice => ({ amount_paid: 0, currency: "usd", charge: null, customer: "cus_1", customer_name: "Acme", customer_email: "pay@acme.com", subscription: "sub_1", paid_out_of_band: false, status_transitions: { paid_at: sec("2026-11-10T12:00:00Z") }, lines: { data: [{ description: "Support", price: { product: "prod_a" } }] }, ...i });
const KNOWN: Known = {
  subs: [{ stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", customer_name: "Acme", customer_email: "pay@acme.com", is_product_plan: false, org_id: "org1", product_name: "Support plan", items: [{ product_id: "prod_a" }] }],
  contacts: [], orgs: [{ id: "org1", name: "Acme" }], lines: LINES,
};

test("import: payment, fee, refund and dispute each become one row of the right business", () => {
  const rows = toRows(
    [
      txn({ id: "txn_pay", reporting_category: "charge", amount: 100_000, fee: 2_930, net: 97_070, source: { id: "ch_1", object: "charge", invoice: "in_1", customer: "cus_1" } }),
      txn({ id: "txn_ref", reporting_category: "refund", amount: -40_000, net: -40_000, created: sec("2026-12-02T12:00:00Z"), source: { id: "re_1", object: "refund", charge: "ch_1" } }),
      txn({ id: "txn_dis", reporting_category: "dispute", amount: -10_000, fee: 1_500, net: -11_500, source: { id: "dp_1", object: "dispute", charge: "ch_1" } }),
      txn({ id: "txn_fee", reporting_category: "fee", amount: -500, net: -500 }),
      txn({ id: "txn_out", reporting_category: "payout", amount: -50_000, net: -50_000 }),
    ],
    [invoice({ id: "in_1", amount_paid: 100_000, charge: "ch_1" }), invoice({ id: "in_2", amount_paid: 25_000, paid_out_of_band: true })],
    KNOWN
  );
  assert.deepEqual(rows.map((r) => [r.id, r.kind, r.amount, r.fee, r.net, r.org_id, r.line_id]), [
    ["txn_pay", "payment", 1000, 29.3, 970.7, "org1", "vop"],
    ["txn_ref", "refund", -400, 0, -400, "org1", "vop"],
    ["txn_dis", "dispute", -100, 15, -115, "org1", "vop"],
    ["txn_fee", "fee", 0, 5, -5, null, "vop"],
    ["in_2", "payment", 250, 0, 250, "org1", "vop"],
  ]);
  const all = totalsOf(stripeEntries(rows as unknown as StripeRow[]));
  assert.deepEqual([all.received, all.costs, all.profit], [750, 49.3, 700.7]);
  // A refund counts in the month it went back, not the month it came in.
  assert.equal(monthTotals(stripeEntries(rows as unknown as StripeRow[]), "2026-12").received, -400);
});

test("import: running it again changes nothing", async () => {
  const { db, tables } = testDb({ stripe_subscriptions: [{ id: "s", ...KNOWN.subs[0] }], contacts: [], organizations: [{ id: "org1", name: "Acme" }], business_lines: LINES.map((l) => ({ ...l })) });
  const read = async () => ({ txns: [txn({ id: "txn_pay", reporting_category: "charge", amount: 5_000, fee: 175, net: 4_825, source: { id: "ch_1", object: "charge", customer: "cus_1" } })], invoices: [] });
  assert.equal(await importStripePayments(db, read), 1);
  assert.equal(await importStripePayments(db, read), 1);
  assert.equal(tables.stripe_payments.length, 1);
});

test("months are Eastern time", () => {
  assert.equal(easternDay("2026-12-01T04:30:00Z"), "2026-11-30");
  assert.equal(easternDay("2026-12-01T05:30:00Z"), "2026-12-01");
  assert.equal(easternDay("2026-07-01T04:30:00Z"), "2026-07-01", "summer time");
  assert.deepEqual(lastMonths("2026-02-10", 3), ["2025-12", "2026-01", "2026-02"]);
});

const row = (r: Partial<StripeRow> = {}): StripeRow => ({ id: "t", kind: "payment", occurred_at: "2026-11-12T15:00:00Z", amount: 5000, fee: 0, line_id: "vop", org_id: "org1", customer_id: "cus_1", customer_name: null, customer_email: "pay@acme.com", subscription_id: null, charge_id: "ch_1", invoice_id: null, description: null, ...r });
const owed = (s: Partial<ScheduleRow> = {}): ScheduleRow => ({ id: "p1", org_id: "org1", amount: 5000, signed_at: "2026-11-01T00:00:00Z", due_date: "2026-11-10", paid_on: "2026-11-11", stripe_charge_id: null, ignored_charge_ids: [], ...s });

test("a scheduled payment and its Stripe payment are never both counted", () => {
  const none = new Map<string, Set<string>>();
  const left = (s: ScheduleRow[], r: StripeRow[], emails = none) => paidOutsideStripe(s, r, emails).map((x) => x.id);
  assert.deepEqual(left([owed({ stripe_charge_id: "ch_1" })], [row()]), [], "settled by Stripe");
  assert.deepEqual(left([owed()], [row()]), [], "marked by hand, and Stripe holds it");
  assert.deepEqual(left([owed()], []), ["p1"], "paid another way");
  assert.deepEqual(left([owed({ paid_on: null })], []), [], "not paid");
  assert.deepEqual(left([owed(), owed({ id: "p2" })], [row()]), ["p2"], "one Stripe payment stands for one scheduled one");
  assert.deepEqual(left([owed()], [row({ org_id: "org2", customer_email: "x@y.com" })]), ["p1"], "another business");
  assert.deepEqual(left([owed()], [row({ org_id: null })], new Map([["org1", new Set(["pay@acme.com"])]])), [], "same address");
  assert.deepEqual(left([owed({ ignored_charge_ids: ["ch_1"] })], [row()]), ["p1"], "staff said it is not that payment");
  assert.deepEqual(left([owed()], [row({ amount: 4999 })]), ["p1"], "another amount");
});

const sub = (r: Partial<Recurring>): Recurring => ({ id: "r", source: "stripe", state: "paying", monthly: 100, lineId: "vop", orgId: null, customerId: "c", subscriptionId: "s", name: "N", plan: "P", startedOn: "2026-11-05", endedOn: null, next: null, method: "Stripe", ...r });

test("recurring revenue is three numbers and a trial is never in paying", () => {
  assert.deepEqual(["active", "trialing", "past_due", "unpaid", "canceled", "incomplete", "incomplete_expired"].map(stateOf), ["paying", "trial", "past_due", "past_due", "cancelled", null, null]);
  const all = [sub({}), sub({ monthly: 50, lineId: "vt" }), sub({ state: "trial", monthly: 900, lineId: "vt" }), sub({ state: "past_due", monthly: 30 }), sub({ state: "cancelled", monthly: 77, endedOn: "2026-12-03" })];
  assert.deepEqual(splitRecurring(all), { paying: { monthly: 150, count: 2 }, trial: { monthly: 900, count: 1 }, past_due: { monthly: 30, count: 1 } });
  assert.deepEqual(splitRecurring(all, "vt"), { paying: { monthly: 50, count: 1 }, trial: { monthly: 900, count: 1 }, past_due: { monthly: 0, count: 0 } });
  assert.deepEqual(changeIn(all, "2026-11"), { started: 5, cancelled: 0, net: 5 });
  assert.deepEqual(changeIn(all, "2026-12"), { started: 0, cancelled: 1, net: -1 });
});

const cost = (c: Partial<Cost> = {}): Cost => ({ id: "c", name: "Server", category: "software_hosting", amount: 40, repeats: "monthly", start_date: "2026-01-31", end_date: null, line_id: "vop", org_id: null, notes: null, ...c });

test("costs land in the months they are due", () => {
  assert.deepEqual(repeatDays("2026-01-31", null, "monthly", "2026-04-30"), ["2026-01-31", "2026-02-28", "2026-03-31", "2026-04-30"]);
  assert.deepEqual(repeatDays("2026-01-15", "2026-03-14", "monthly", "2026-12-31"), ["2026-01-15", "2026-02-15"], "ends before the third");
  assert.deepEqual(repeatDays("2024-02-29", null, "yearly", "2026-12-31"), ["2024-02-29", "2025-02-28", "2026-02-28"]);
  assert.deepEqual(repeatDays("2026-05-01", null, "once", "2026-12-31"), ["2026-05-01"]);
  assert.deepEqual(repeatDays("2027-01-01", null, "monthly", "2026-12-31"), [], "not due yet");
  const entries = costEntries([cost(), cost({ id: "y", repeats: "yearly", amount: 120, start_date: "2026-02-01", line_id: "vt" }), cost({ id: "o", repeats: "once", amount: 9, start_date: "2026-02-20" })], "2026-12-31");
  assert.equal(monthTotals(entries, "2026-02").costs, 169);
  assert.equal(monthTotals(entries, "2026-02", "vt").costs, 120);
  assert.equal(monthTotals(entries, "2026-03").costs, 40);
});

const outside = (c: Partial<OutsideClient> = {}): OutsideClient => ({ id: "o1", org_id: "org1", line_id: "vop", monthly_amount: 300, start_date: "2026-10-05", end_date: null, payment_method: "Check", notes: null, ...c });
const mark = (m: Partial<OutsideMonth> = {}): OutsideMonth => ({ outside_client_id: "o1", month: "2026-10-01", status: "received", amount: 300, received_on: "2026-10-06", ...m });

test("a client who pays another way: only months marked received are money", () => {
  const marks = [mark(), mark({ month: "2026-11-01", status: "missed", received_on: null })];
  assert.deepEqual(dueMonths(outside(), marks, "2026-12-04").map((m) => [m.month, m.mark?.status ?? null]), [["2026-11", "missed"], ["2026-10", "received"]]);
  assert.equal(totalsOf(outsideEntries([outside()], marks)).received, 300);
  assert.equal(outsideState(outside(), marks, "2026-12-04"), "past_due");
  assert.equal(outsideState(outside(), [mark()], "2026-12-04"), "paying");
  assert.equal(outsideState(outside({ end_date: "2026-11-30" }), marks, "2026-12-04"), "cancelled");
  assert.deepEqual(missedPayments({ outside: [outside()], months: marks, names: { orgs: new Map([["org1", "Acme"]]), customers: new Map() } }).map((m) => [m.name, monthOf(m.month), m.amount]), [["Acme", "2026-11", 300]]);
});

test("profit per client: what they paid, less fees and the costs assigned to them", () => {
  const entries: Entry[] = [
    ...stripeEntries([row({ amount: 1000, fee: 30 }), row({ id: "r", kind: "refund", amount: -100 })]),
    ...costEntries([cost({ org_id: "org1", amount: 200, repeats: "once" }), cost({ id: "shared", amount: 999, repeats: "once" })], "2026-12-31"),
  ];
  const [acme, ...rest] = clientRows({ recurring: [sub({ orgId: "org1", customerId: "cus_1", next: "2027-01-07" })], entries, schedule: [], names: { orgs: new Map([["org1", "Acme"]]), customers: new Map() }, today: "2026-12-31" }, "vop");
  assert.deepEqual([acme.name, acme.total, acme.costs, acme.profit, acme.state, acme.next, acme.since], ["Acme", 900, 230, 670, "paying", "2027-01-07", "2026-11-12"]);
  assert.equal(rest.length, 0);
});

test("no money in: no margin, not a zero", () => {
  assert.equal(totalsOf([]).margin, null);
  assert.equal(totalsOf([{ kind: "in", day: "2026-11-01", amount: 200, lineId: "vop", orgId: null }, { kind: "cost", day: "2026-11-01", amount: 50, lineId: "vop", orgId: null }]).margin, 75);
});

test("CSV: commas, quotes and formulas are safe", () => {
  assert.equal(toCsv([["Name", "Amount"], ['A "B", Inc', -4.5], ["=SUM(A1)", null]]), 'Name,Amount\r\n"A ""B"", Inc",-4.5\r\n\'=SUM(A1),');
});

test("saving a cost: checked, and never deleted with its business line", async () => {
  const LINE = "11111111-1111-4111-8111-111111111111";
  const { db, tables } = testDb({ business_lines: [{ ...VOP, id: LINE }], finance_costs: [] });
  const good = { name: "Server", category: "software_hosting", repeats: "monthly", amount: "40", start_date: "2026-12-01", line_id: LINE };
  await createItem(db, "costs", good, "me");
  assert.equal(tables.finance_costs[0].amount, 40);
  for (const bad of [{ amount: "0" }, { amount: "-5" }, { amount: "abc" }, { name: " " }, { category: "x" }, { start_date: "2026-02-31" }, { end_date: "2026-11-01" }, { line_id: "" }]) await assert.rejects(createItem(db, "costs", { ...good, ...bad }, "me"), FinanceError, JSON.stringify(bad));
  await assert.rejects(createItem(db, "constructor", {}, "me"), FinanceError);
  await assert.rejects(deleteItem(db, "lines", LINE), FinanceError);
  assert.equal(tables.finance_costs.length, 1);
});

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true, recursive: true }).filter((f) => f.isFile()).map((f) => join(f.parentPath, f.name));

test("Finance is the owner's: menu, every page, every route and every table", () => {
  for (const role of ["client_owner", "client_user", "verus_staff"]) assert.ok(!navFor(role).some((e) => e.href.startsWith("/finance")), role);
  assert.deepEqual(navFor("verus_admin").filter((e) => e.group === "Finance").map((e) => e.label), ["Overview", "Income by client", "Costs"]);
  const pages = files("src/app/(app)/finance").filter((f) => f.endsWith("page.tsx"));
  assert.equal(pages.length, 3);
  for (const p of pages) assert.match(readFileSync(p, "utf8"), /await (openFinance|requireAdminPage)\(\)/, p);
  const routes = files("src/app/api/finance");
  assert.equal(routes.length, 2);
  for (const r of routes) {
    const text = readFileSync(r, "utf8");
    assert.equal(text.match(/export async function/g)?.length, text.match(/return asOwner\(/g)?.length, r);
  }
  const sql = readFileSync("supabase/migrations/0075_finance_one_page_stage65.sql", "utf8");
  const locked = sql.slice(sql.lastIndexOf("foreach", sql.indexOf("enable row level security")), sql.indexOf("enable row level security"));
  for (const t of ["business_lines", "stripe_payments", "outside_clients", "outside_client_months", "other_revenue", "finance_costs", "finance_dismissed_bills"]) assert.ok(locked.includes(`'${t}'`), t);
  assert.doesNotMatch(sql, /create policy/i, "no policy: only the server reads these");
});

test("Stripe stays read-only", () => {
  for (const f of [...files("src/modules/stripe"), ...files("src/modules/finance")].filter((x) => !x.endsWith(".test.ts"))) {
    const text = readFileSync(f, "utf8");
    if (text.includes("api.stripe.com")) assert.doesNotMatch(text, /method:\s*["'](POST|DELETE|PUT|PATCH)/, f);
  }
});
