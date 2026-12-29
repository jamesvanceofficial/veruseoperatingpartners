// Stage 58: from the results call to a paying client. No network, no real database.
import assert from "node:assert/strict";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { BUILD_TIER_INFO, SUPPORT_TIER_INFO } from "./assessments/buildTiers";
import { isBusinessDay, addBusinessDays } from "./automation/businessDays";
import { isStoppable } from "./automation/email";
import { stopAddresses } from "./automation/leads";
import { phasesFromScopeText } from "./buildPackages/generatePlan";
import { clientOrgOf, meetingIsForClient, reportIsForClient } from "./clientPortal/rules";
import { disqualify, DisqualifyError } from "./opportunities/disqualify";
import { PIPELINE_STAGES, STAGE_LABELS, type PipelineStage } from "./opportunities/labels";
import { FOLLOW_UP_STAGES, isDisqualified, OLD_STAGES, stageAfter, type DealEvent } from "./opportunities/moves";
import { VERUS_PRICING } from "./opportunities/pricing";
import { advanceDeal } from "./opportunities/stageTransition";
import { finishAnswer, queueProposalReminders } from "./proposals/afterAnswer";
import { createProposalFromDeal, markProposalSent, ProposalError, recordProposalAcceptance, recordProposalDecline, tiersForFreeAssessment, updateProposal } from "./proposals/data";
import { cleanPaymentLink } from "./proposals/paymentLink";
import { computePaymentSplit, firstYearValueFor } from "./proposals/prices";
import { proposalStepsDue } from "./proposals/reminders";
import { matchCustomerToOrg } from "./stripe/match";
import { computeResponseDueDate, resolvedAtFor } from "./support/sla";

// Nothing here may ever send an email, whatever the machine running it has set.
delete process.env.RESEND_API_KEY;

const DAY = 86_400_000;

test("stages: eight of them, and every old one has a home", () => {
  assert.deepEqual(PIPELINE_STAGES.map((s) => STAGE_LABELS[s]), ["Lead", "Assessment finished", "Call booked", "Call held", "Proposal sent", "Client", "Lost", "Nurture"]);
  assert.deepEqual(OLD_STAGES, {
    lead: "lead", discovery_scheduled: "call_booked", discovery_completed: "call_held", assessment_proposed: "call_held", assessment_sold: "call_held",
    build_package_proposed: "proposal_sent", build_package_sold: "client", support_subscription_active: "client", lost: "lost", nurture: "nurture",
  });
});

test("moves: each event moves a deal forward, never backwards", () => {
  const events: [DealEvent, PipelineStage][] = [["assessment_finished", "assessment_finished"], ["call_booked", "call_booked"], ["call_held", "call_held"], ["proposal_sent", "proposal_sent"], ["proposal_accepted", "client"]];
  const live: PipelineStage[] = PIPELINE_STAGES.filter((s) => s !== "lost" && s !== "nurture");
  for (const [event, to] of events) for (const from of live) assert.equal(stageAfter({ stage: from, lost_reason: null }, event), live.indexOf(to) > live.indexOf(from) ? to : null, `${event} from ${from}`);
});

test("moves: a parked deal comes back only for a booking, a proposal or a signature", () => {
  for (const stage of ["lost", "nurture"]) {
    assert.equal(stageAfter({ stage, lost_reason: null }, "assessment_finished"), null);
    assert.equal(stageAfter({ stage, lost_reason: null }, "call_held"), null);
    assert.equal(stageAfter({ stage, lost_reason: null }, "call_booked"), "call_booked");
    assert.equal(stageAfter({ stage, lost_reason: null }, "proposal_accepted"), "client");
  }
  assert.equal(stageAfter({ stage: "lost", lost_reason: "Disqualified: no company" }, "call_booked"), null);
});

test("moves: declining parks the deal in Nurture, but never a client's", () => {
  assert.equal(stageAfter({ stage: "proposal_sent", lost_reason: null }, "proposal_declined"), "nurture");
  assert.equal(stageAfter({ stage: "client", lost_reason: null }, "proposal_declined"), null);
  assert.equal(stageAfter({ stage: "lost", lost_reason: null }, "proposal_declined"), null);
});

test("moves: every move is written to the history once", async () => {
  const { db, tables } = testDb({ opportunities: [{ id: "d", stage: "lead", lost_reason: null }] });
  assert.equal(await advanceDeal(db, "d", "call_booked"), true);
  assert.equal(await advanceDeal(db, "d", "assessment_finished"), false);
  assert.equal(await advanceDeal(db, "d", "call_booked"), false);
  assert.equal(tables.opportunities[0].stage, "call_booked");
  assert.deepEqual(tables.opportunity_stage_history.map((h) => [h.from_stage, h.to_stage, h.changed_by]), [["lead", "call_booked", null]]);
});

test("follow-up email runs in Lead and Assessment finished only", () => {
  assert.deepEqual(PIPELINE_STAGES.filter((s) => FOLLOW_UP_STAGES.includes(s)), ["lead", "assessment_finished"]);
  for (const kind of ["followup_1", "missed_call", "proposal_reminder_1"]) assert.ok(isStoppable(kind), kind);
  for (const kind of ["proposal_accepted", "client_invite", "booking_confirmation", "instant_reply"]) assert.ok(!isStoppable(kind), kind);
});

const company = (over: Row = {}): Record<string, Row[]> => ({
  organizations: [{ id: "o", name: "ZZ Co", type: "prospect", status: "active", annual_revenue_estimate: null, employee_count_estimate: null, location_count: null, is_demo: false, ...over }],
  opportunities: [{ id: "d", org_id: "o", stage: "call_held", lost_reason: null, primary_contact_id: null }],
  leads: [{ id: "l", org_id: "o", opportunity_id: "d", full_name: "Pat Example", email: "pat@example.com" }],
  contacts: [{ id: "c", org_id: "o", full_name: "Pat Example", email: "Pat@Example.com", is_primary: true }],
  profiles: [{ id: "owner", role: "verus_admin", email: "owner@example.com" }],
});

test("disqualify: deal lost with the reason, email stopped, company inactive", async () => {
  const { db, tables } = testDb({ ...company(), automated_emails: [{ id: "e1", org_id: "o", audience: "visitor", kind: "followup_2", status: "queued" }, { id: "e2", org_id: "o", audience: "visitor", kind: "scan_result", status: "queued" }] });
  await disqualify(db, { leadId: "l" }, "  not a  business ", "staff");
  assert.equal(tables.opportunities[0].stage, "lost");
  assert.equal(tables.opportunities[0].lost_reason, "Disqualified: not a business");
  assert.ok(isDisqualified(tables.opportunities[0] as { stage: string; lost_reason: string }));
  assert.equal(tables.organizations[0].status, "inactive");
  assert.deepEqual(tables.email_stops.map((s) => s.email), ["pat@example.com"]);
  assert.deepEqual(tables.automated_emails.map((e) => e.status), ["stopped", "queued"]);
  assert.equal(tables.opportunity_stage_history[0].changed_by, "staff");
});

test("disqualify: a client is refused and nothing changes", async () => {
  const { db, tables } = testDb(company());
  tables.opportunities[0].stage = "client";
  await assert.rejects(disqualify(db, { orgId: "o" }, "x", "staff"), DisqualifyError);
  assert.equal(tables.organizations[0].status, "active");
  assert.equal(tables.email_stops, undefined);
});

test("disqualify: only a Lost deal with that reason counts, old or new wording", () => {
  assert.ok(isDisqualified({ stage: "lost", lost_reason: "Disqualified: spam" }));
  assert.ok(isDisqualified({ stage: "lost", lost_reason: "disqualified" }));
  assert.ok(!isDisqualified({ stage: "lost", lost_reason: "Went with someone else" }));
  assert.ok(!isDisqualified({ stage: "lead", lost_reason: "Disqualified: undone" }));
});

test("stop list: the same address is never added twice", async () => {
  const { db, tables } = testDb({});
  await stopAddresses(db, ["a@example.com", "a@example.com"]);
  await stopAddresses(db, ["a@example.com"]);
  assert.equal(tables.email_stops.length, 1);
});

/** A company with a finished free assessment: Operations weakest, then Systems, then People. */
function withFreeAssessment() {
  const names: [string, number, number][] = [["Operations", 20, 1], ["Systems", 15, 2], ["People", 15, 3], ["Leadership", 12, 9], ["Sales", 10, 9]];
  const tables = {
    ...company(),
    assessments: [{ id: "a", org_id: "o", opportunity_id: "d", assessment_type: "quick_scan", status: "completed", enterprise_score: 41, band_id: "b", completed_at: "2026-12-01T00:00:00Z" }],
    assessment_bands: [{ id: "b", label: "Emerging Operator", min_score: 40, max_score: 59 }],
    assessment_categories: names.map(([name, weight], i) => ({ id: `c${i}`, name, weight, sort_order: i })),
    assessment_category_scores: names.map(([name, weight, score], i) => ({ id: `s${i}`, assessment_id: "a", category_id: `c${i}`, raw_score: score, weighted_score: (score / 10) * weight, bottleneck_rank: i + 1, not_applicable_count: 0, category: { name, weight } })),
    meetings: [{ id: "m", org_id: "o", opportunity_id: "d", meeting_type: "discovery_call", notes: "They quote jobs by hand.", scheduled_at: "2026-12-02T15:00:00Z" }],
  } as Record<string, Row[]>;
  return testDb(tables);
}

test("proposal from a free assessment: results, call notes, Foundation Build, and no claim of a full assessment", async () => {
  const { db, tables } = withFreeAssessment();
  const { id } = await createProposalFromDeal(db, "d", "staff");
  const p = tables.proposals[0];
  assert.equal(p.id, id);
  assert.equal(p.source, "free_assessment");
  assert.equal(p.company_name, "ZZ Co");
  assert.equal(p.enterprise_score, 41);
  assert.equal(p.client_email, "pat@example.com");
  assert.equal(p.call_notes_text, "They quote jobs by hand.");
  assert.equal(p.build_tier, "foundation");
  assert.equal(p.support_tier, "base");
  assert.equal(p.build_price, BUILD_TIER_INFO.foundation.price);
  assert.equal(p.first_year_value, BUILD_TIER_INFO.foundation.price! + SUPPORT_TIER_INFO.base.price! * 9);
  assert.match(String(p.constraints_text), /#1 Operations[\s\S]*#2 Systems[\s\S]*#3 People/);
  assert.equal(String(p.constraints_text).match(/What we would fix first/g)?.length, 3);
  for (const [key, value] of Object.entries(p)) if (typeof value === "string" && key.endsWith("_text")) assert.doesNotMatch(value, /business assessment|full assessment/i, key);
});

test("proposal: refused without a finished assessment", async () => {
  const { db, tables } = withFreeAssessment();
  tables.assessments[0].status = "in_progress";
  await assert.rejects(createProposalFromDeal(db, "d", null), ProposalError);
});

test("proposal: a known company size uses the recommendation logic", () => {
  const report = { orgName: "ZZ Co", assessment: { enterprise_score: 41 }, categoryScores: [] };
  assert.deepEqual(tiersForFreeAssessment(report, null), { buildTier: "foundation", supportTier: "base" });
  assert.notEqual(tiersForFreeAssessment(report, { annual_revenue_estimate: 20_000_000, employee_count_estimate: 120, location_count: 6 }).buildTier, "foundation");
});

test("prices: a new build size or support tier recomputes the split and first year; edited text stays", async () => {
  const { db, tables } = withFreeAssessment();
  const { id } = await createProposalFromDeal(db, "d", null);
  await updateProposal(db, id, { paymentTerms: "half_upfront" });
  await updateProposal(db, id, { timelineText: "My own words." });
  await updateProposal(db, id, { buildTier: "growth", supportTier: "growth" });
  const p = tables.proposals[0];
  const price = BUILD_TIER_INFO.growth.price!;
  assert.equal(p.build_price, price);
  assert.equal(Number(p.deposit_amount) + Number(p.balance_amount), price);
  assert.equal(p.first_year_value, price + SUPPORT_TIER_INFO.growth.price! * 9);
  assert.equal(p.support_price_label, SUPPORT_TIER_INFO.growth.priceLabel);
  assert.equal(p.timeline_text, "My own words.");
  assert.match(String(p.recommendation_text), new RegExp(BUILD_TIER_INFO.growth.label));
  await updateProposal(db, id, { buildPrice: 12_345 });
  assert.equal(p.first_year_value, firstYearValueFor(12_345, "growth"));
  assert.deepEqual(computePaymentSplit(1000, "paid_in_full"), { deposit: 1000, balance: null });
});

test("pipeline: the subscription line follows the Base plan", () => {
  assert.match(VERUS_PRICING.subscription, new RegExp(`\\$${SUPPORT_TIER_INFO.base.price}\\+/month`));
});

test("payment link: https only", () => {
  assert.equal(cleanPaymentLink(" https://buy.stripe.com/test_1 "), "https://buy.stripe.com/test_1");
  assert.equal(cleanPaymentLink(""), null);
  for (const bad of ["javascript:alert(1)", "http://buy.stripe.com/x", "buy.stripe.com/x", "https://a:b@evil.example/"]) assert.equal(cleanPaymentLink(bad), false, bad);
});

async function sentProposal() {
  const world = withFreeAssessment();
  const { id } = await createProposalFromDeal(world.db, "d", null);
  await markProposalSent(world.db, id, "staff");
  return { ...world, id };
}

test("acceptance: client stage, build package as signed, kickoff task, both emails; running it again adds nothing", async () => {
  const { db, tables, id } = await sentProposal();
  assert.equal(tables.opportunities[0].stage, "proposal_sent");
  assert.ok(tables.proposals[0].share_token);
  assert.equal(await recordProposalAcceptance(db, id, { signedName: "Pat Example", signedTitle: "Owner" }), true);
  assert.equal(await recordProposalAcceptance(db, id, { signedName: "Pat Example", signedTitle: "Owner" }), false);
  await finishAnswer(db, id);
  tables.proposals[0].answered_done_at = null;
  await finishAnswer(db, id);

  assert.equal(tables.opportunities[0].stage, "client");
  assert.equal(tables.build_packages.length, 1);
  const pkg = tables.build_packages[0];
  assert.deepEqual([pkg.proposal_id, pkg.tier, pkg.support_tier, pkg.price], [id, "foundation", "base", BUILD_TIER_INFO.foundation.price]);
  assert.equal(tables.build_package_phases.length, phasesFromScopeText(tables.proposals[0].scope_of_work_text as string, [])!.length);
  assert.ok(tables.build_package_scope_items.length > 0);
  assert.equal(tables.tasks.length, 1);
  assert.equal(tables.tasks[0].title, "Schedule kickoff");
  assert.equal(tables.tasks[0].assignee, "owner");
  assert.ok(isBusinessDay(tables.tasks[0].due_date as string));
  const mail = tables.automated_emails;
  assert.deepEqual(mail.map((e) => [e.kind, e.recipient]).sort(), [["proposal_accepted", "pat@example.com"], ["staff_proposal_accepted", "owner@example.com"]]);
  assert.match(JSON.stringify(mail.find((e) => e.kind === "staff_proposal_accepted")!.payload), /no payment link/i);
});

test("acceptance: the payment link reaches the client's email", async () => {
  const { db, tables, id } = await sentProposal();
  await updateProposal(db, id, { paymentLink: "https://buy.stripe.com/test_1" });
  await recordProposalAcceptance(db, id, { signedName: "Pat", signedTitle: "" });
  await finishAnswer(db, id);
  assert.match(JSON.stringify(tables.automated_emails.find((e) => e.kind === "proposal_accepted")!.payload), /buy\.stripe\.com\/test_1/);
});

test("decline: the reason is kept, the deal goes to Nurture, the owner is told, nothing is built", async () => {
  const { db, tables, id } = await sentProposal();
  assert.equal(await recordProposalDecline(db, id, "Not this year"), true);
  await finishAnswer(db, id);
  assert.equal(tables.proposals[0].decline_reason, "Not this year");
  assert.equal(tables.opportunities[0].stage, "nurture");
  assert.deepEqual(tables.automated_emails.map((e) => e.kind), ["staff_proposal_declined"]);
  assert.deepEqual([...(tables.build_packages ?? []), ...(tables.tasks ?? [])], []);
});

const DAYS = { proposal_reminders_enabled: true, proposal_first_days: 3, proposal_second_days: 7, proposal_alert_days: 10 };

test("reminders: day 3, day 7, then the owner on day 10; any answer or a revoked link stops them", () => {
  const sent = Date.parse("2026-12-01T15:00:00Z");
  const p = { status: "sent" as const, sent_at: new Date(sent).toISOString(), share_token: "t", share_token_revoked_at: null, share_token_expires_at: null };
  const due = (day: number, over: object = {}, s: object = {}) => proposalStepsDue({ ...p, ...over }, { ...DAYS, ...s }, sent + day * DAY);
  assert.deepEqual([2.9, 3, 4.1, 7, 8.1, 10].map((d) => due(d)), [[], ["proposal_reminder_1"], [], ["proposal_reminder_2"], [], ["staff_proposal_unsigned"]]);
  for (const over of [{ status: "accepted" }, { status: "declined" }, { status: "draft" }, { share_token_revoked_at: p.sent_at }]) for (const d of [3, 7, 10]) assert.deepEqual(due(d, over), []);
  assert.deepEqual(due(3, {}, { proposal_reminders_enabled: false }), []);
  assert.deepEqual(due(5, {}, { proposal_first_days: 5 }), ["proposal_reminder_1"]);
});

test("reminders: recorded once however often the job runs, and never to someone who asked to stop", async () => {
  const { db, tables, id } = await sentProposal();
  const now = Date.parse(tables.proposals[0].sent_at as string) + 3 * DAY;
  await queueProposalReminders(db, DAYS as never, now);
  await queueProposalReminders(db, DAYS as never, now + 60_000);
  assert.deepEqual(tables.automated_emails.map((e) => e.dedupe_key), [`proposal_reminder_1:${id}:${now - 3 * DAY}`]);
  await stopAddresses(db, ["pat@example.com"]);
  await queueProposalReminders(db, DAYS as never, now + 4 * DAY);
  assert.equal(tables.automated_emails.length, 1);
});

test("Stripe: a contact's email attaches the subscription; two companies with it stay for a person", () => {
  const orgs = [{ id: "o1", name: "Acme LLC" }, { id: "o2", name: "Other" }];
  const contacts = [{ org_id: "o1", email: "Pay@Example.com" }, { org_id: "o1", email: "both@example.com" }, { org_id: "o2", email: "both@example.com" }];
  assert.deepEqual(matchCustomerToOrg({ email: "pay@example.com", name: "Anything" }, contacts, orgs), { orgId: "o1", method: "email" });
  assert.equal(matchCustomerToOrg({ email: "both@example.com", name: "Acme" }, contacts, orgs), null);
  assert.deepEqual(matchCustomerToOrg({ email: "new@example.com", name: "ACME, Inc." }, contacts, orgs), { orgId: "o1", method: "name" });
  assert.equal(matchCustomerToOrg({ email: "new@example.com", name: "Nobody" }, contacts, orgs), null);
});

test("client access: their own company only, and only what is theirs", () => {
  const profile = { id: "p", full_name: null, email: null, role: "client_user" as const, org_id: "o", access_removed_at: null };
  assert.equal(clientOrgOf(profile), "o");
  assert.equal(clientOrgOf({ ...profile, access_removed_at: "2026-12-01" }), null);
  assert.equal(clientOrgOf({ ...profile, role: "verus_staff" }), null);
  assert.equal(clientOrgOf(null), null);
  const meeting = { org_id: "o", opportunity_id: null, meeting_type: "build_kickoff" };
  assert.ok(meetingIsForClient(meeting, "o"));
  for (const over of [{ org_id: "x" }, { opportunity_id: "d" }, { meeting_type: "discovery_call" }, { meeting_type: "internal_verus_review" }]) assert.ok(!meetingIsForClient({ ...meeting, ...over }, "o"));
  const report = { org_id: "o", assessment_type: "full", status: "completed", pricing_released: true };
  assert.ok(reportIsForClient(report, "o"));
  for (const over of [{ org_id: "x" }, { assessment_type: "quick_scan" }, { status: "in_progress" }, { pricing_released: false }, { pricing_released: null }]) assert.ok(!reportIsForClient({ ...report, ...over }, "o"));
});

test("support: due times skip evenings, weekends and federal holidays; closing keeps the resolved date", () => {
  // Thursday, December 24, 2026, 4:00 PM Eastern. Friday is Christmas, so the next business day is Monday the 28th.
  const due = computeResponseDueDate("growth", new Date("2026-12-24T21:00:00Z"))!;
  assert.equal(new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(due), "2026-12-28");
  assert.equal(computeResponseDueDate("custom", new Date()), null);
  assert.equal(addBusinessDays("2026-12-24", 2), "2026-12-29");
  assert.equal(resolvedAtFor("closed", "2026-12-01T00:00:00Z", new Date("2026-12-24T00:00:00Z")), "2026-12-01T00:00:00Z");
});
