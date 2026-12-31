// Stage 61: who is qualified, what the forms accept, what Meta hears, and the way back.
import assert from "node:assert/strict";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { isStillWaiting, isUnsorted, liftStops, stopAddresses, type Lead } from "../automation/leads";
import { buildCatalog, matcher, tally } from "../marketingOps/attribution";
import { nextFollowUp } from "../marketingOps/leadStatus";
import { toRows, withLeads } from "../marketingOps/rows";
import type { MarketingLead, MarketingReport, ReportPerson } from "../marketingOps/types";
import { DisqualifyError, disqualify, isTurnedAway, requalify, sortLead, sortLeftovers } from "../opportunities/disqualify";
import { answerProblems, companyProblem, contactRoleFor, isQualified, nameProblem, NO_ANSWERS, readAnswers, ROLES } from "./rules";

delete process.env.RESEND_API_KEY;

test("only owners, partners, managers and directors are qualified", () => {
  assert.deepEqual(ROLES.map((r) => [r, isQualified(r)]), [["owner", true], ["manager", true], ["employee", false], ["none", false]]);
  assert.equal(isQualified(null), null);
  assert.deepEqual([null, ...ROLES].map(contactRoleFor), ["owner", "owner", "manager", null, null]);
});

test("a name needs letters and can't be an address", () => {
  for (const ok of ["Pat Example", "José", "李雷", "Mary-Ann O'Neil", "Robert Smith 3rd", "Dr. Lane Street", "John Smith III"]) assert.equal(nameProblem(ok), null, ok);
  for (const bad of ["", "  ", "12345", "!!!", "123 Main Street", "4501 N Oak Ave", "12 st", "77 Old Mill Rd.", "Pat 123 Main St"]) assert.ok(nameProblem(bad), bad);
});

test("a company name needs two letters", () => {
  for (const ok of ["RBL Safety", "7-Eleven", "AB", "Ñu Co", "1-800-Flowers"]) assert.equal(companyProblem(ok), null, ok);
  for (const bad of ["", "20%", "123", "---", "A", "5 !"]) assert.ok(companyProblem(bad), bad);
});

test("both questions are required, except team size without a business", () => {
  assert.ok(answerProblems({ role: null, teamSize: "1" }).role);
  assert.ok(answerProblems({ role: "boss", teamSize: "1" }).role);
  assert.ok(answerProblems({ role: "owner", teamSize: null }).teamSize);
  assert.ok(answerProblems({ role: "employee", teamSize: "many" }).teamSize);
  assert.deepEqual(answerProblems({ role: "none", teamSize: null }), {});
  assert.deepEqual(readAnswers({ role: "none", teamSize: "2-5" }, "Pat", "None yet"), { answers: { ...NO_ANSWERS, role: "none" } });
  assert.deepEqual(readAnswers({}, "Pat", "20%"), { answers: NO_ANSWERS }, "a form that never asks is left as it was");
  assert.ok("problem" in readAnswers({ role: "owner", teamSize: "1" }, "Pat", "20%"));
  assert.ok("problem" in readAnswers({ role: null, teamSize: "1" }, "Pat", "Acme"));
});

test("Meta hears about a lead only on a plain yes, once", async () => {
  const sent: unknown[][] = [];
  Object.assign(globalThis, { window: { fbq: (...a: unknown[]) => sent.push(a) }, document: { createElement: () => ({}), head: { appendChild: () => {} } } });
  try {
    const { applyAdTags, reportLead } = await import("../tracking/adTags");
    // One waits for the tags to load, the rest come after.
    for (const not of [false, null, undefined, "true"]) reportLead(not);
    reportLead(true);
    applyAdTags({ metaPixelId: "1", googleTagId: null }, true);
    const queued = (window as unknown as { fbq: { queue: unknown[][] } }).fbq.queue;
    const leads = () => [...sent, ...queued].filter((e) => e[1] === "Lead").length;
    assert.equal(leads(), 1);
    for (const not of [false, null, undefined]) reportLead(not);
    assert.equal(leads(), 1);
    reportLead(true);
    assert.equal(leads(), 2);
    assert.ok(queued.some((e) => e[1] === "PageView"), "page views stay");
  } finally {
    Reflect.deleteProperty(globalThis, "window");
    Reflect.deleteProperty(globalThis, "document");
  }
});

const LONG_AGO = "2026-12-01T00:00:00.000Z";
const world = (role: string | null, over: Record<string, Row[]> = {}): Record<string, Row[]> => ({
  organizations: [{ id: "o", type: "prospect", status: "active" }],
  opportunities: [{ id: "d", org_id: "o", stage: "lead", lost_reason: null }],
  leads: [{ id: "l", org_id: "o", opportunity_id: "d", email: "pat@example.com", business_role: role, sorted_at: null, requalified_at: null, created_at: LONG_AGO }],
  contacts: [{ id: "c", org_id: "o", email: "Pat@example.com" }],
  ...over,
});
const leadIn = (t: Record<string, Row[]>) => t.leads.find((l) => l.id === "l") as unknown as Lead;

test("sorting: an employee is disqualified by the same path as the button", async () => {
  const { db, tables } = testDb(world("employee"));
  assert.ok(isUnsorted(leadIn(tables)));
  assert.equal(await isStillWaiting(db, leadIn(tables)), false, "no follow-up even before it is sorted");
  assert.equal(await isTurnedAway(db, leadIn(tables)), true);
  await sortLead(db, leadIn(tables));
  assert.equal(tables.opportunities[0].stage, "lost");
  assert.equal(tables.opportunities[0].lost_reason, "Disqualified: they said they are an employee, not an owner or manager");
  assert.equal(tables.organizations[0].status, "inactive");
  assert.deepEqual(tables.email_stops.map((s) => [s.email, s.reason]), [["pat@example.com", "role"]]);
  assert.ok(tables.leads[0].sorted_at);
  assert.equal(tables.automated_emails?.length ?? 0, 0);
  assert.equal(await isTurnedAway(db, leadIn(tables)), true);
});

test("sorting: an owner, a manager and a form that never asked stay in the pipeline", async () => {
  for (const role of ["owner", "manager", null]) {
    const { db, tables } = testDb(world(role));
    await sortLead(db, leadIn(tables));
    assert.equal(tables.opportunities[0].stage, "lead");
    assert.equal(tables.organizations[0].status, "active");

    assert.equal(await isTurnedAway(db, leadIn(tables)), false);
  }
});

test("sorting: the job finishes what a cut-short request left, and nothing else", async () => {
  const { db, tables } = testDb(world("none"));
  await sortLeftovers(db, Date.parse(LONG_AGO) + 60_000);
  assert.equal(tables.opportunities[0].stage, "lead", "still inside its own request");
  await sortLeftovers(db, Date.parse(LONG_AGO) + 600_000);
  assert.equal(tables.opportunities[0].stage, "lost");
});

test("sorting: an answer on a public form never silences someone with a live deal elsewhere", async () => {
  const t = world("employee");
  t.contacts.push({ id: "c2", org_id: "o2", email: "PAT@example.com" });
  t.opportunities.push({ id: "d2", org_id: "o2", stage: "proposal_sent", lost_reason: null });
  const { db, tables } = testDb(t);
  await sortLead(db, leadIn(tables));
  assert.equal(tables.opportunities[0].stage, "lost");
  assert.equal(tables.opportunities[1].stage, "proposal_sent");
  assert.equal(tables.email_stops?.length ?? 0, 0);
});

test("stops: one the person asked for wins, and is never lifted", async () => {
  const { db, tables } = testDb({});
  await stopAddresses(db, ["a@example.com"], "role");
  await stopAddresses(db, ["a@example.com"]);
  assert.equal(tables.email_stops[0].reason, "asked");
  await stopAddresses(db, ["a@example.com"], "disqualified");
  assert.equal(tables.email_stops[0].reason, "asked");
  await liftStops(db, ["A@example.com"], ["role", "disqualified"]);
  assert.equal(tables.email_stops.length, 1);
});

test("sending the form again as the owner lifts a stop set by the earlier answer, not one set by staff", async () => {
  for (const [reason, left] of [["role", 0], ["disqualified", 1], ["asked", 1]] as const) {
    const { db, tables } = testDb(world("owner", { email_stops: [{ email: "pat@example.com", reason }] }));
    await sortLead(db, leadIn(tables));
    assert.equal(tables.email_stops.length, left, reason);
  }
});

test("requalify: deal, company and follow-ups come back", async () => {
  const { db, tables } = testDb(world("employee"));
  await sortLead(db, leadIn(tables));
  tables.assessments = [{ id: "a", opportunity_id: "d", status: "completed" }]; // finished while it was Lost
  assert.deepEqual(await requalify(db, "d", "staff"), { stage: "assessment_finished" });
  assert.equal(tables.opportunities[0].stage, "assessment_finished");
  assert.equal(tables.opportunities[0].lost_reason, null);
  assert.equal(tables.organizations[0].status, "active");
  assert.equal(tables.email_stops.length, 0);
  assert.ok(tables.leads[0].requalified_at);
  assert.equal(isUnsorted(leadIn(tables)), false, "the job won't disqualify it again");
  await sortLeftovers(db, Date.now() + 600_000);
  assert.equal(tables.opportunities[0].stage, "assessment_finished");
  assert.equal(tables.opportunity_stage_history.at(-1)!.changed_by, "staff");
  await assert.rejects(requalify(db, "d", "staff"), DisqualifyError);
});

test("requalify: undoes the button too, back to the stage it was at, and keeps a stop they asked for", async () => {
  const { db, tables } = testDb(world(null, { email_stops: [{ email: "pat@example.com", reason: "asked" }] }));
  tables.opportunities[0].stage = "call_held";
  await disqualify(db, { opportunityId: "d" }, "spam", "staff");
  await requalify(db, "d", "staff");
  assert.equal(tables.opportunities[0].stage, "call_held");
  assert.equal(tables.email_stops.length, 1);
});

test("requalify: follow-ups count their days from then", () => {
  const s = { reminders_enabled: true, reminder_first_hours: 24, reminder_second_hours: 1, followup_enabled: true, followup_first_days: 1, followup_second_days: 3, followup_third_days: 7 };
  const lead = { opportunityId: "d", stage: "lead", hasNewer: false, stopped: false, bookings: [], emails: [], createdAt: LONG_AGO, requalifiedAt: null } as unknown as MarketingLead;
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(nextFollowUp(lead, s, now), null);
  assert.deepEqual(nextFollowUp({ ...lead, requalifiedAt: "2026-12-20T00:00:00Z" }, s, now), { step: 1, at: Date.parse("2026-12-21T00:00:00Z") });
});

test("marketing: qualified and disqualified land on the campaign, the ad set and the ad", () => {
  const person = (id: string, disqualified: boolean, utmContent: string | null, utmTerm: string | null): ReportPerson => ({ id, utmCampaign: "start", utmContent, utmTerm, steps: {}, answers: [], score: null, band: null, leadDay: "2026-12-27", disqualified, monthly: 0, categories: [] });
  const people = [person("1", false, "ad1", "set1"), person("2", true, "ad1", null), person("3", true, null, "set1"), person("4", true, "ad2", null)];
  const report: MarketingReport = { visitors: [{ day: "2026-12-27", n: 5, utmCampaign: "start", utmContent: "ad3", utmTerm: "set2" }], people, campaigns: [], adSets: [], ads: [], spendByDay: [] };
  const catalog = buildCatalog(report);
  const counts = tally(report, catalog, { from: null, to: "2026-12-28" });
  const q = (key: string) => { const c = counts.by.get(key)!; return [c.leads, c.qualified, c.disqualified]; };
  assert.deepEqual(q("campaign:start"), [4, 1, 3]);
  assert.deepEqual(q("adset:start|set|set1"), [3, 1, 2]);
  assert.deepEqual(q("ad:start|ad1"), [2, 1, 1]);
  assert.deepEqual(q("ad:start|ad2"), [1, 0, 1]);
  const all = toRows(catalog, counts, "7");
  assert.deepEqual(all[0].children!.map((r) => r.key), ["adset:start|set|set1", "adset:start|set|set2", "ad:start|ad2"]);
  assert.deepEqual(withLeads(all)[0].children!.map((r) => r.key), ["adset:start|set|set1", "ad:start|ad2"]);

  const meta = { ...report, campaigns: [{ id: "c", name: "Start", status: null }], adSets: [{ id: "set1", campaignId: "c", name: "S", status: null }], ads: [] };
  assert.deepEqual(matcher(buildCatalog(meta))({ utmCampaign: null, utmContent: "gone", utmTerm: "set1" }), { campaignId: "c", adSetId: "set1", adId: null });
});
