import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCatalog, filterReport, matcher, tally } from "./attribution";
import { countSteps, funnelRows, questionRows, resultStats } from "./funnel";
import { currentStep, nextAction, nextFollowUp, passesFilter, revenueRange } from "./leadStatus";
import { rangeOf } from "./period";
import { adsWithoutLeads, costlyAds, funnelDrops, leadsNotBooked, syncFailing } from "./watch";
import type { AutomationSettings } from "../automation/settings";
import type { MarketingLead, MarketingReport, MetaAd, ReportPerson } from "./types";

const ad = (id: string, campaignId: string, over: Partial<MetaAd> = {}): MetaAd => ({ id, name: `Ad ${id}`, status: "ACTIVE", campaignId, adSetId: `s-${campaignId}`, thumbnail: null, spend: 0, impressions: 0, clicks: 0, linkClicks: 0, metaLeads: 0, ...over });
const person = (id: string, over: Partial<ReportPerson> = {}): ReportPerson => ({ id, utmCampaign: null, utmContent: null, steps: {}, answers: [], score: null, band: null, leadDay: null, disqualified: false, monthly: 0, categories: [], ...over });
const report = (over: Partial<MarketingReport> = {}): MarketingReport => ({ visitors: [], people: [], campaigns: [], adSets: [], ads: [], spendByDay: [], ...over });
const RANGE = { from: "2026-12-01", to: "2026-12-31" };

const META = report({
  campaigns: [{ id: "c1", name: "VOP | Leads | Start", status: "ACTIVE" }, { id: "c2", name: "VOP Retarget", status: "PAUSED" }],
  adSets: [{ id: "s-c1", name: "Set", status: "ACTIVE", campaignId: "c1" }],
  ads: [ad("111", "c1", { spend: 40, impressions: 1000, linkClicks: 20, metaLeads: 3 }), ad("222", "c2", { spend: 10 })],
});

test("attribution: the ad ID wins, then the campaign, then nothing", () => {
  const match = matcher(buildCatalog(META));
  assert.deepEqual(match({ utmContent: "111", utmCampaign: null }), { campaignId: "c1", adSetId: "s-c1", adId: "111" });
  assert.deepEqual(match({ utmContent: "111", utmCampaign: "VOP Retarget" }), { campaignId: "c1", adSetId: "s-c1", adId: "111" }, "ad beats a disagreeing campaign tag");
  assert.deepEqual(match({ utmContent: "999", utmCampaign: "vop-leads-start" }), { campaignId: "c1", adSetId: null, adId: null }, "campaign by name");
  assert.deepEqual(match({ utmContent: null, utmCampaign: "c2" }), { campaignId: "c2", adSetId: null, adId: null }, "campaign by ID");
  assert.equal(match({ utmContent: "999", utmCampaign: "something else" }), null);
  assert.equal(match({ utmContent: null, utmCampaign: null }), null);
  assert.equal(match({ utmContent: null, utmCampaign: "|||" }), null);
});

test("attribution: without Meta, the utm values stand in", () => {
  const r = report({ visitors: [{ day: "2026-12-20", utmCampaign: "a", utmContent: "1", n: 5 }, { day: "2026-12-20", utmCampaign: "b", utmContent: "1", n: 2 }, { day: "2026-12-20", utmCampaign: null, utmContent: null, n: 9 }] });
  const catalog = buildCatalog(r);
  assert.equal(catalog.fromMeta, false);
  assert.deepEqual(catalog.campaigns.map((c) => c.id), ["a", "b"]);
  const t = tally(r, catalog, RANGE);
  assert.equal(t.by.get("ad:a|1")!.visitors, 5, "same ad tag under two campaigns stays apart");
  assert.equal(t.by.get("ad:b|1")!.visitors, 2);
  assert.equal(t.unattributed.visitors, 9);
  assert.equal(t.total.visitors, 16);
});

test("tally: spend, leads and revenue roll up once per person and always add up", () => {
  const r = {
    ...META,
    visitors: [{ day: "2026-12-20", utmCampaign: null, utmContent: "111", n: 10 }],
    people: [
      person("p1", { utmContent: "111", leadDay: "2026-12-20", steps: { assessment_finished: "2026-12-20", call_booked: "2026-12-21", client_won: "2026-12-22" }, monthly: 500 }),
      person("p1", { utmContent: "111", leadDay: "2026-12-20" }),
      person("p2", { utmCampaign: "vop-leads-start", leadDay: "2026-12-21" }),
      person("p3", { leadDay: "2026-11-02", steps: { call_booked: "2026-12-02" } }),
    ],
  };
  const t = tally(r, buildCatalog(r), RANGE);
  assert.deepEqual([t.total.leads, t.fromAds.leads, t.unattributed.leads], [2, 2, 0], "a lead from before the period is not a lead in it");
  assert.deepEqual([t.by.get("campaign:c1")!.leads, t.by.get("ad:111")!.leads], [2, 1]);
  assert.deepEqual([t.total.booked, t.unattributed.booked], [2, 1]);
  assert.deepEqual([t.fromAds.clients, t.fromAds.monthly], [1, 500]);
  assert.deepEqual([t.fromAds.spend, t.by.get("campaign:c1")!.spend, t.by.get("ad:111")!.metaLeads], [50, 40, 3]);
  assert.equal(filterReport(r, buildCatalog(r), { campaign: "c1", ad: null }).people.length, 3);
  assert.equal(filterReport(r, buildCatalog(r), { campaign: null, ad: "111" }).people.length, 2);
});

test("funnel: each step counts once per person", () => {
  const counts = countSteps({
    visitors: [{ day: "2026-12-20", utmCampaign: null, utmContent: null, n: 10 }],
    people: [person("a", { steps: { form_submitted: "x", assessment_started: "x" } }), person("a", { steps: { form_submitted: "y" } }), person("b", { steps: { landing_viewed: "x", form_submitted: "x" } })],
  });
  assert.deepEqual(counts, { landing_viewed: 10, form_submitted: 2, assessment_started: 1 });
  const rows = funnelRows(counts);
  assert.deepEqual(rows.slice(0, 4).map((r) => [r.count, r.rate, r.lost]), [[10, null, null], [2, 0.2, 8], [1, 0.5, 1], [0, 0, 1]]);
  assert.equal(rows[4].rate, null, "no rate from an empty step");
});

test("questions: reached, quit and answers", () => {
  const all = Array.from({ length: 20 }, (_, i) => [i + 1, 2] as [number, number]);
  const rows = questionRows([
    person("done", { steps: { assessment_started: "x", assessment_finished: "x" }, answers: all }),
    person("quit at 3", { steps: { assessment_started: "x" }, answers: [[1, 0], [2, null]] }),
    person("quit at 1", { steps: { assessment_started: "x" } }),
    person("stuck after 20", { steps: { assessment_started: "x" }, answers: all }),
    person("never started", { steps: { form_submitted: "x" } }),
  ]);
  assert.deepEqual(rows.slice(0, 4).map((r) => [r.reached, r.quit]), [[4, 1], [3, 0], [3, 1], [2, 0]]);
  assert.deepEqual([rows[19].reached, rows[19].quit], [2, 1]);
  assert.deepEqual(rows[0].answers, [1, 0, 2, 0]);
  assert.equal(rows[1].notApplicable, 1);
});

test("results: average, bands and the three weakest", () => {
  const categories = [["Sales", 1, 10], ["People", 1, 15], ["Vision", 2, 3], ["Finance", 9, 10]].map(([categoryName, rawScore, weight]) => ({ categoryName, rawScore, weight }) as ReportPerson["categories"][number]);
  const s = resultStats([person("a", { steps: { assessment_finished: "x" }, score: 40, band: "B", categories }), person("b", { steps: { assessment_finished: "x" }, score: 61, band: "B", categories }), person("c", { score: 99 })], ["A", "B"]);
  assert.deepEqual([s.finished, s.average], [2, 50.5]);
  assert.deepEqual(s.bands, [{ band: "A", count: 0 }, { band: "B", count: 2 }]);
  assert.deepEqual(s.weakest.map((w) => w.category), ["People", "Sales", "Vision"]);
});

const NOW = Date.parse("2026-12-24T12:00:00Z");
const H = 3_600_000;
const ago = (h: number) => new Date(NOW - h * H).toISOString();
const S = { reminders_enabled: true, reminder_first_hours: 24, reminder_second_hours: 1, followup_enabled: true, followup_first_days: 1, followup_second_days: 3, followup_third_days: 7 } as AutomationSettings;
const lead = (over: Partial<MarketingLead> = {}): MarketingLead => ({
  id: "l", orgId: "o", opportunityId: "op", origin: "contact_form", name: "A", company: "B", email: "a@example.com", phone: null, createdAt: ago(30), source: null, utmSource: null, utmCampaign: null, utmContent: null, utmTerm: null, role: null, teamSize: null, requalifiedAt: null, businessType: null, businessTypeOther: null, website: null, reviewReason: null, again: [],
  disqualified: false, lostReason: null, stage: "lead", orgNotes: null, hasNewer: false, stopped: false, steps: { form_submitted: "x" }, assessment: { id: "as", score: 50, band: "B", completedAt: ago(30) }, bookings: [], emails: [], ...over,
});
const booking = (startsInHours: number, over = {}) => ({ id: "b", meetingId: "m", status: "booked" as const, startsAt: ago(-startsInHours), endsAt: ago(-startsInHours - 0.5), timeSetAt: ago(200), heldAt: null, missedAt: null, ...over });
const email = (kind: string, status: "queued" | "sent" | "failed" | "stopped" = "sent", over = {}) => ({ id: kind, kind, audience: "visitor" as const, subject: "s", status, bookingId: null, createdAt: ago(5), sentAt: null, notBefore: null, ...over });

test("next automatic action", () => {
  assert.deepEqual(nextFollowUp(lead({ createdAt: ago(2) }), S, NOW), { step: 1, at: NOW + 22 * H });
  assert.equal(nextFollowUp(lead({ emails: [email("followup_1")] }), S, NOW)!.step, 2);
  assert.equal(nextFollowUp(lead({ createdAt: ago(24 * 5) }), S, NOW)!.step, 3, "a follow-up over a day late is skipped");
  for (const o of [{ stopped: true }, { hasNewer: true }, { stage: "lost" }, { bookings: [booking(5)] }]) assert.equal(nextFollowUp(lead(o), S, NOW), null);
  assert.deepEqual(nextAction(lead({ bookings: [booking(48)] }), S, NOW), { label: "First call reminder", at: new Date(NOW + 24 * H).toISOString() });
  assert.equal(nextAction(lead({ bookings: [booking(5)] }), S, NOW).label, "Second call reminder");
  assert.equal(nextAction(lead({ bookings: [booking(5, { timeSetAt: ago(-4.5) })] }), S, NOW).label, "Asks you if the call happened");
  assert.equal(nextAction(lead({ bookings: [booking(-3)] }), S, NOW).label, "Counts the call as held if you don't answer");
  assert.equal(nextAction(lead({ bookings: [booking(-3, { missedAt: ago(1) })], emails: [email("missed_call", "queued", { notBefore: ago(-8) })] }), S, NOW).label, "Missed-call email");
  assert.equal(nextAction(lead({ stage: "lost" }), S, NOW).at, null);
});

test("lead steps, filters and revenue range", () => {
  assert.equal(currentStep(lead({ steps: { form_submitted: "x", assessment_finished: "x" } })), "Assessment finished");
  const missed = lead({ steps: { call_booked: "x", call_no_show: "x" }, bookings: [booking(-30, { missedAt: ago(20) })] });
  assert.equal(currentStep(missed), "No-show");
  assert.deepEqual(["not-booked", "booked", "no-show", ""].map((f) => passesFilter(missed, f)), [false, false, true, true]);
  assert.deepEqual(["not-booked", "booked", "no-show"].map((f) => passesFilter(lead(), f)), [true, false, false]);
  assert.equal(revenueRange("Revenue range (self-reported via the free assessment): $1M to $5M\nMore"), "$1M to $5M");
  assert.equal(revenueRange(null), null);
});

test("watch: spend with no leads", () => {
  const a = { id: "1", name: "A", status: "ACTIVE", spend: 60, leads: 0 };
  assert.equal(adsWithoutLeads([a], 60).length, 1, "exactly the limit counts");
  assert.equal(adsWithoutLeads([{ ...a, spend: 59.99 }, { ...a, leads: 1 }, { ...a, status: "PAUSED" }], 60).length, 0);
});

test("watch: cost per lead over double the average", () => {
  const cheap = { id: "1", name: "A", status: "ACTIVE", spend: 40, leads: 4 };
  const dear = { id: "2", name: "B", status: "ACTIVE", spend: 60, leads: 1 };
  assert.deepEqual(costlyAds([cheap, dear]).map((f) => f.key), ["ad_costly_leads:2"]); // average 20
  assert.equal(costlyAds([cheap, { ...dear, spend: 26 }]).length, 0);
  assert.equal(costlyAds([{ ...cheap, leads: 3 }, dear]).length, 0, "fewer than five leads is too few to judge");
});

test("watch: a step's conversion halves", () => {
  const prev = { landing_viewed: 100, form_submitted: 20 };
  assert.deepEqual(funnelDrops({ landing_viewed: 100, form_submitted: 10 }, prev).map((f) => f.key), ["funnel_drop:form_submitted"]);
  assert.equal(funnelDrops({ landing_viewed: 100, form_submitted: 11 }, prev).length, 0);
  assert.equal(funnelDrops({ landing_viewed: 19, form_submitted: 0 }, prev).length, 0, "needs 20 people");
  assert.equal(funnelDrops({ landing_viewed: 100 }, { landing_viewed: 100 }).length, 0, "nothing to fall from");
});

test("watch: finished, not booked, and no follow-up on its way", () => {
  const flagged = (o: Partial<MarketingLead>, s = S) => leadsNotBooked([lead(o)], s, 24, NOW).length;
  assert.equal(flagged({}), 0, "the follow-up is due, so nothing to flag");
  assert.equal(flagged({ emails: [email("followup_1")], createdAt: ago(24 * 20) }), 0);
  assert.equal(flagged({ stopped: true }), 1);
  assert.equal(flagged({}, { ...S, followup_enabled: false }), 1);
  assert.equal(flagged({ createdAt: ago(24 * 20), emails: [email("followup_1", "failed")] }), 1);
  for (const o of [{ assessment: null }, { bookings: [booking(5)] }, { stage: "lost" }, { hasNewer: true }, { assessment: { id: "a", score: 1, band: null, completedAt: ago(23) } }]) assert.equal(flagged({ stopped: true, ...o }), 0);
});

test("watch: two failed syncs in a row", () => {
  const [ok, bad] = [{ status: "success", error: null }, { status: "error", error: "Expired." }];
  assert.equal(syncFailing([bad, bad, ok]).length, 1);
  for (const runs of [[bad], [bad, ok, bad], [ok, bad, bad], []]) assert.equal(syncFailing(runs).length, 0);
});

test("period: today is included, in the booking time zone", () => {
  assert.deepEqual(rangeOf("7", "America/New_York", new Date("2026-12-24T03:00:00Z")), { from: "2026-12-17", to: "2026-12-23" });
  assert.equal(rangeOf("all", "UTC").from, null);
});
