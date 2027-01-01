// Stage 70, no 1,000 cap: every list and every number against a throwaway database holding more than 1,200 of
// each record (scripts/large-data.sql, after the migrations). Never run on the live one: it only accepts this machine.
//   TEST_DB_URL=http://127.0.0.1:... TEST_DB_KEY=... npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { listAssessments } from "@/modules/assessments/data";
import { assistantStats } from "@/modules/assistant/staff";
import { listBilling } from "@/modules/billing/data";
import { listBuildPackages } from "@/modules/buildPackages/data";
import { getTodayNumbers, listNeeds } from "@/modules/dashboard/needs";
import { loadFinance } from "@/modules/finance/data";
import { listWaiting, planResults } from "@/modules/followups/data";
import { listAudit } from "@/modules/integrations/audit";
import { listCalls } from "@/modules/integrations/inbound";
import { OPERATIONS, runOperation } from "@/modules/integrations/operations";
import { listDeliveries } from "@/modules/integrations/webhooksOut";
import { getReport, listLeads } from "@/modules/marketingOps/data";
import { listMeetings } from "@/modules/meetings/data";
import { countSteps, listBusinesses, listSources } from "@/modules/opportunities/pipeline";
import { listOrganizations, listOrgOptions } from "@/modules/organizations/data";
import { listEvents } from "@/modules/organizations/timeline";
import { getFigures } from "@/modules/outreach/campaigns";
import { listProspects } from "@/modules/outreach/data";
import { listProjects } from "@/modules/projects/data";
import { listProposals } from "@/modules/proposals/data";
import { listStripeSubscriptions, listSyncRuns } from "@/modules/stripe/data";
import { listSubscriptions } from "@/modules/subscriptions/data";
import { listTickets } from "@/modules/support/data";
import { listTasks } from "@/modules/tasks/data";
import { countThreads, listItems, listThreads } from "@/modules/thread/data";
import { PER_PAGE, type Paged } from "./paging";
import { wholeFetch } from "./supabase/wholeFetch";

const { TEST_DB_URL: url, TEST_DB_KEY: key } = process.env;
const here = Boolean(url && key && /^http:\/\/127\.0\.0\.1:/.test(url));
const skip = here ? false : "needs a throwaway database on this machine (TEST_DB_URL, TEST_DB_KEY)";
const db: SupabaseClient = here ? createClient(url!, key!, { auth: { persistSession: false }, global: { fetch: wholeFetch as typeof fetch } }) : (null as never);

/** Counted by the database itself. */
const count = async (table: string, narrow: (q: any) => any = (q) => q): Promise<number> => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { count: n, error } = await narrow(db.from(table).select("*", { count: "exact", head: true }));
  assert.equal(error, null, table);
  return n!;
};

type List = [name: string, read: (page: number) => Promise<{ rows: unknown[]; total: number }>, truth: () => Promise<number>, keyOf?: string];
const LISTS: List[] = [
  ["pipeline", (page) => listBusinesses(db, { page, place: "all" }), () => count("v_businesses", (q) => q.not("step", "is", null).eq("is_demo", false)), "org_id"],
  ["clients", (page) => listOrganizations(db, { page }), () => count("organizations")],
  ["assessments", (page) => listAssessments(db, { page }), () => count("assessments")],
  ["proposals", (page) => listProposals(db, { page }), () => count("proposals")],
  ["calls and meetings", (page) => listMeetings(db, { page }), () => count("meetings")],
  ["builds", (page) => listBuildPackages(db, { page }), () => count("build_packages")],
  ["projects", (page) => listProjects(db, { page }), () => count("projects")],
  ["tasks", (page) => listTasks(db, { page }), () => count("tasks")],
  ["tickets", (page) => listTickets(db, { page }), () => count("support_tickets")],
  ["support plans", (page) => listSubscriptions(db, { page }), () => count("subscriptions")],
  ["billing", (page) => listBilling(db, { page }, true), () => count("v_billing", (q) => q.eq("is_demo", false)), "org_id"],
  ["conversations", (page) => listThreads(db, { view: "all", page }), () => count("v_threads"), "thread_key"],
  ["prospects", (page) => listProspects(db, { q: "", list: "", tag: "", campaign: "", state: "", page }, []), () => count("outreach_prospects")],
  ["messages waiting for approval", (page) => listWaiting(db, page), () => count("followup_messages", (q) => q.eq("state", "waiting"))],
  ["needs you today", (page) => listNeeds(db, page), () => count("v_needs")],
  ["change history", (page) => listAudit(db, page), () => count("integration_audit")],
  ["webhook calls out", (page) => listDeliveries(db, page), () => count("webhook_deliveries")],
  ["webhook calls in", (page) => listCalls(db, page), () => count("inbound_calls")],
  ["Stripe syncs", (page) => listSyncRuns(db, page), () => count("stripe_sync_runs")],
];

test("large: every list shows the true total and reaches the last record", { skip, concurrency: 4 }, async (t) => {
  await Promise.all(LISTS.map(([name, read, truth, keyOf = "id"]) => t.test(name, async () => {
    const [first, real] = await Promise.all([read(1), truth()]);
    assert.ok(real > 1200, `${name}: only ${real} in the test database`);
    assert.equal(first.total, real);
    assert.equal(first.rows.length, PER_PAGE);
    const pages = Math.ceil(real / PER_PAGE);
    const seen = new Set(first.rows.map((r) => (r as Record<string, unknown>)[keyOf]));
    for (let page = 2; page <= pages; page += 6) for (const p of await Promise.all(Array.from({ length: Math.min(6, pages - page + 1) }, (_, i) => read(page + i)))) for (const r of p.rows) seen.add((r as Record<string, unknown>)[keyOf]);
    assert.equal(seen.size, real, "page by page, every record once");
    assert.deepEqual((await read(pages + 5)).rows.length, PER_PAGE, "past the end: the first page, not an error");
  })));
});

test("large: search and filters look at every record, not at the page", { skip }, async () => {
  const last = await listBusinesses(db, { q: "company 02399", place: "all" }) as Paged<{ name: string }>;
  assert.deepEqual([last.total, last.rows[0].name], [1, "ZZ Company 02399"]);
  const steps = await countSteps(db, { place: "all" });
  for (const [step, n] of Object.entries(steps)) assert.equal(n, await count("v_businesses", (q) => q.eq("step", step).eq("is_demo", false)), `step ${step}`);
  const views = await countThreads(db);
  assert.equal(views.all, await count("v_threads"));
  assert.deepEqual(await listSources(db), ["Facebook", "Google"]);
});

test("large: one long conversation and one long history are whole", { skip }, async () => {
  const { data } = await db.from("v_thread_items").select("thread_key").eq("body", "Long 1").single();
  const thread = data!.thread_key as string;
  const real = await count("v_thread_items", (q) => q.eq("thread_key", thread));
  const [page, all] = [await listItems(db, thread, 1), await count("v_timeline", (q) => q.eq("org_id", thread))];
  assert.ok(real > 1200);
  assert.equal(page.total, real);
  assert.ok((await listItems(db, thread, Math.ceil(real / PER_PAGE))).rows.length > 0);
  assert.equal((await listEvents(db, thread, true, 1)).total, all);
});

test("large: whole reads, totals and sums match a direct count", { skip }, async () => {
  const f = await loadFinance(db);
  assert.equal(f.stripe.length, await count("stripe_payments"));
  assert.equal(f.costs.length, await count("finance_costs"));
  assert.equal(f.revenue.length, await count("other_revenue"));
  assert.equal(f.costs.reduce((n, c) => n + c.amount, 0), 1250);
  assert.equal((await listStripeSubscriptions(db)).length, await count("stripe_subscriptions"));
  assert.equal((await listOrgOptions(db)).length, await count("organizations"));
  const ever = { from: null, to: "2099-01-01" } as never;
  assert.equal((await listLeads(db, ever, "UTC")).length, await count("leads"));
  const report = await getReport(db, ever, "UTC");
  assert.equal(report.people.length, await count("funnel_events", (q) => q.eq("step", "assessment_started")));
  assert.equal(report.visitors.reduce((n, v) => n + v.n, 0), await count("funnel_events", (q) => q.eq("step", "landing_viewed")));
  assert.equal((await assistantStats(db, { from: null, to: "2099-01-01" }, "UTC")).reduce((n, s) => n + s.started, 0), await count("assistant_conversations", (q) => q.eq("channel", "web")));
  assert.equal((await getFigures(db)).reduce((n, x) => n + Number((x as unknown as { sent: number }).sent), 0), await count("outreach_messages", (q) => q.eq("status", "sent")));
  const plans = [...(await planResults(db)).values()];
  assert.equal(plans.reduce((n, p) => n + p.waiting, 0), await count("followup_messages", (q) => q.eq("state", "waiting")));
  const today = await getTodayNumbers(db, "2000-01-01T00:00:00Z");
  assert.equal(today.clients, await count("organizations", (q) => q.eq("type", "active_client").eq("status", "active").eq("is_demo", false)));
  assert.equal(today.builds, await count("build_packages", (q) => q.eq("status", "in_progress")));
  assert.equal(today.open, Object.values(today.steps).reduce((a, b) => a + b, 0));
});

test("large: the API's own lists carry the true total too", { skip }, async () => {
  const search = OPERATIONS.filter((o) => o.name.startsWith("search_"));
  for (const op of search) {
    const answer = (await runOperation(db, op, { permissions: ["read"] } as never, { limit: 5 })) as { total: number };
    assert.ok(answer.total > 1200, `${op.name}: ${answer.total}`);
  }
});
