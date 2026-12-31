// Stage 60: the payment plan, its schedule, reminders, Stripe matching, and the document's text rules.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { AutomationSettings } from "@/modules/automation/settings";
import { BUILD_TIER_INFO, type BuildTier } from "@/modules/assessments/buildTiers";
import { ownerToday } from "@/shared/ownerTime";
import { testDb, type Row } from "@/shared/testDb";
import { finishAnswer } from "./afterAnswer";
import { ProposalError, recordProposalAcceptance, returnProposalToDraft, updateProposal, validUntil } from "./data";
import { canBeAdded, docPhasesFrom, NEXT_STEPS, nextStepsFrom, totalWeeksOf, weakAreasFrom } from "./documentText";
import { addMonths, dueDateFor, dueWords, matchStripePayments, paymentState, paymentStepsDue, planLines, type OwedPayment, type PaymentStep, type StripePayment } from "./paymentPlan";
import { platformProof } from "./platformProof";
import { paymentReminderStillApplies, queuePaymentReminders, receivedPayments, setPaymentPaid, settleFromStripe, type ClientPayment } from "./schedule";

delete process.env.RESEND_API_KEY;
const DAY = 86_400_000;
const deposit = (percent: number, count: number) => ({ terms: "deposit_payments" as const, percent, count });
const amounts = (price: number, percent: number, count: number) => planLines(price, deposit(percent, count)).map((l) => l.amount);

test("payment split: whole dollars, the remainder last, and always the full price", () => {
  assert.deepEqual(amounts(22_500, 25, 3), [5625, 5625, 5625, 5625]);
  assert.deepEqual(amounts(15_000, 25, 3), [3750, 3750, 3750, 3750]);
  assert.deepEqual(amounts(10_000, 25, 7), [2500, 1071, 1071, 1071, 1071, 1071, 1071, 1074]);
  for (const price of [1, 7, 999, 9500, 12_345, 12_345.67, 15_000, 22_500, 30_000, 100_001])
    for (const percent of [1, 10, 25, 33, 50, 90])
      for (const count of [1, 2, 3, 6, 11, 24]) {
        const parts = amounts(price, percent, count);
        assert.equal(Math.round(parts.reduce((a, b) => a + b, 0) * 100), Math.round(price * 100), `${price} ${percent}% x${count}`);
        assert.ok(parts.slice(0, -1).every(Number.isInteger) && parts.every((a) => a > 0), `${price} ${percent}% x${count}: ${parts}`);
        if (Number.isInteger(price)) assert.ok(parts.every(Number.isInteger));
        assert.ok(parts.slice(1, -1).every((a) => a === parts[1]), "every payment but the last is equal");
      }
});

test("payment split: the two older plans, and no price", () => {
  const plan = (terms: "paid_in_full" | "half_upfront") => ({ terms, percent: 25, count: 3 });
  assert.deepEqual(planLines(22_500, plan("paid_in_full")).map((l) => l.amount), [22_500]);
  assert.deepEqual(planLines(22_501, plan("half_upfront")).map((l) => l.amount), [11_250.5, 11_250.5]);
  assert.deepEqual(planLines(null, deposit(25, 3)), []);
});

test("due dates: the first payment one month after signing, short months and new years included", () => {
  assert.deepEqual([0, 1, 2, 3].map((n) => dueDateFor("deposit_payments", n, "2026-12-29")), ["2026-12-29", "2027-01-29", "2027-02-28", "2027-03-29"]);
  assert.deepEqual([1, 2, 13].map((n) => addMonths("2027-01-31", n)), ["2027-02-28", "2027-03-31", "2028-02-29"]);
  assert.equal(dueDateFor("half_upfront", 1, "2026-12-29"), null);
  assert.deepEqual([0, 1, 2].map((n) => dueWords("deposit_payments", n)), ["At signing", "1 month after signing", "2 months after signing"]);
});

const S = { payment_reminders_enabled: true, payment_reminder_days: 3, payment_overdue_days: 3 };

test("reminders: before it is due, on the day, then the owner; none once paid, off, or without a date", () => {
  const due = (today: string, over: object = {}, s: object = {}): PaymentStep[] => paymentStepsDue({ number: 1, due_date: "2027-02-10", paid_on: null, ...over }, { ...S, ...s }, today);
  assert.deepEqual(["2027-02-06", "2027-02-07", "2027-02-09", "2027-02-10", "2027-02-11", "2027-02-12", "2027-02-13", "2027-03-30"].map((d) => due(d)[0] ?? null), [null, "payment_reminder_before", "payment_reminder_before", "payment_reminder_due", null, null, "staff_payment_overdue", "staff_payment_overdue"]);
  for (const day of ["2027-02-07", "2027-02-10", "2027-02-20"]) {
    assert.deepEqual(due(day, { paid_on: "2027-02-01" }), []);
    assert.deepEqual(due(day, { due_date: null }), []);
    assert.deepEqual(due(day, {}, { payment_reminders_enabled: false }), []);
  }
  assert.deepEqual(due("2027-02-03", {}, { payment_reminder_days: 7 }), ["payment_reminder_before"]);
  assert.deepEqual(due("2027-02-13", {}, { payment_overdue_days: 5 }), []);
  // The one due at signing: the confirmation asks for it, so only the owner is told when it is late.
  assert.deepEqual([due("2027-02-10", { number: 0 }), due("2027-02-13", { number: 0 })], [[], ["staff_payment_overdue"]]);
  assert.deepEqual(["2027-02-02", "2027-02-03", "2027-02-10", "2027-02-11"].map((d) => paymentState({ due_date: "2027-02-10", paid_on: null }, d)), ["later", "soon", "soon", "overdue"]);
});

const owed = (over: Partial<OwedPayment> & { id: string }): OwedPayment => ({ org_id: "o", number: 0, amount: 5625, signed_at: "2027-01-10T12:00:00Z", paid_on: null, marked_at: null, stripe_charge_id: null, ignored_charge_ids: [], ...over });
const charge = (id: string, day: string, over: Partial<StripePayment> = {}): StripePayment => ({ id, emails: ["pat@example.com"], cents: 562_500, at: Date.parse(`${day}T15:00:00Z`), ...over });
const EMAILS = new Map([["o", new Set(["pat@example.com"])], ["x", new Set(["pat@example.com", "other@example.com"])]]);
const pairs = (charges: StripePayment[], rows: OwedPayment[]) => matchStripePayments(charges, rows, EMAILS).map((m) => `${m.chargeId}>${m.paymentId}`);

test("Stripe matching: same email, same amount, after signing, the earliest open payment, each used once", () => {
  const rows = [owed({ id: "p0" }), owed({ id: "p1", number: 1 }), owed({ id: "p2", number: 2 })];
  assert.deepEqual(pairs([charge("c2", "2027-02-10"), charge("c1", "2027-01-11")], rows), ["c1>p0", "c2>p1"]);
  assert.deepEqual(pairs([charge("a", "2027-01-11", { cents: 562_400 })], rows), [], "another amount");
  assert.deepEqual(pairs([charge("a", "2027-01-11", { emails: ["someone@example.com"] })], rows), [], "another email");
  assert.deepEqual(pairs([charge("a", "2027-01-09")], rows), [], "before signing");
  assert.deepEqual(pairs([charge("c1", "2027-01-11")], [owed({ id: "p0", paid_on: "2027-01-11", stripe_charge_id: "c1" }), rows[1]]), [], "already used");
  assert.deepEqual(pairs([charge("c1", "2027-01-11")], [owed({ id: "p0", ignored_charge_ids: ["c1"] }), rows[1]]), [], "staff said it isn't");
  assert.deepEqual(pairs([charge("c1", "2027-01-11")], [rows[0], owed({ id: "x0", org_id: "x" })]), [], "two companies could claim it");
});

test("Stripe matching: a payment marked by hand takes the Stripe payment staff had seen, not the next month's", () => {
  const rows = [owed({ id: "p0", paid_on: "2027-01-12", marked_at: "2027-01-12T09:00:00Z" }), owed({ id: "p1", number: 1 })];
  assert.deepEqual(matchStripePayments([charge("c1", "2027-01-11")], rows, EMAILS).map((m) => [m.paymentId, m.alreadyPaid]), [["p0", true]]);
  assert.deepEqual(pairs([charge("c1", "2027-01-11"), charge("c2", "2027-02-10")], rows), ["c1>p0", "c2>p1"]);
});

test("Stripe: only money that arrived and stayed counts, from any email on it", () => {
  const c = { id: "ch", amount: 100, amount_refunded: 0, currency: "usd", created: 1, paid: true, status: "succeeded", customer: { email: "A@Example.com" }, billing_details: { email: "b@example.com" }, receipt_email: "a@example.com" };
  assert.deepEqual(receivedPayments([c])[0].emails, ["a@example.com", "b@example.com"]);
  for (const over of [{ status: "failed" }, { paid: false }, { currency: "cad" }, { amount_refunded: 1 }]) assert.deepEqual(receivedPayments([{ ...c, ...over }]), []);
});

test("Can be added: nothing that says VERUS won't do something, for every build size", () => {
  assert.deepEqual(canBeAdded("• Paid advertising\n• Not included: Payroll setup\n• We do not build mobile apps\n• Won’t cover travel\n\n• No-show reminders"), ["Paid advertising", "Payroll setup", "No-show reminders"]);
  assert.deepEqual(canBeAdded(null), []);
  for (const tier of Object.keys(BUILD_TIER_INFO) as BuildTier[]) for (const line of canBeAdded(BUILD_TIER_INFO[tier].excluded.map((e) => `• ${e}`).join("\n"))) assert.doesNotMatch(line, /\b(not|won.t|don.t|never|exclu\w+|isn.t)\b|that.s custom/i, `${tier}: ${line}`);
});

test("document text: weak areas from both kinds of proposal, and words that fit no slot are kept", () => {
  const [full, free, own] = weakAreasFrom("#1 Operations (3.6 / 10)\nWork lives in people's heads.\nWhat it typically costs a business your size: Hours a day.\nWhat fixing it involves: One written way.\n\n#2 Sales (0 / 10)\nWhat it costs you: Lost quotes.\nWhat we would fix first: Follow-up.\n\nMy own paragraph.");
  assert.deepEqual(full, { name: "Operations", score: 3.6, intro: ["Work lives in people's heads."], cost: "Hours a day.", fix: "One written way." });
  assert.deepEqual([free.name, free.score, free.cost, free.fix], ["Sales", 0, "Lost quotes.", "Follow-up."]);
  assert.deepEqual([own.name, own.intro], [null, ["My own paragraph."]]);
});

test("document text: phases, weeks and steps", () => {
  const phases = docPhasesFrom("Foundation & Scope Lock (Week 1)\n• Kickoff\nWhat you get: A signed scope\n\nOperations Build (Weeks 2-4)\n• SOPs\nA note\n• Dashboards");
  assert.deepEqual(phases.map((p) => [p.name, p.weeks, p.items, p.youGet, p.notes]), [["Foundation & Scope Lock", { from: 1, to: 1 }, ["Kickoff"], "A signed scope", []], ["Operations Build", { from: 2, to: 4 }, ["SOPs", "Dashboards"], null, ["A note"]]]);
  assert.equal(totalWeeksOf(phases), 4);
  assert.equal(totalWeeksOf(docPhasesFrom("Build\n• One thing")), null);
  assert.deepEqual(nextStepsFrom("Sign this proposal.\nWe schedule the kickoff call.\nFoundation & Scope Lock begins."), NEXT_STEPS);
  assert.deepEqual(nextStepsFrom("1. Call us\n2. Start"), ["Call us", "Start"]);
});

test("work we've built: every default has a real screen and a line; an unknown one is left out", () => {
  const shown = platformProof(["rbl-safety", "etrax", "verus-trading", "gone"]);
  assert.deepEqual(shown.map((p) => p.slug), ["rbl-safety", "verus-trading"], "etrax has no clean capture yet, so it is left out");
  assert.ok(shown.every((p) => p.line && p.shot.file));
});

const settings = { ...S, booking_time_zone: "America/New_York", missed_send_time: "09:00" } as AutomationSettings;
const world = (over: { org?: Row; proposal?: Row } = {}) =>
  testDb({
    profiles: [{ id: "owner", role: "verus_admin", email: "owner@example.com" }],
    organizations: [{ id: "o", name: "ZZ Co", type: "prospect", status: "active", is_demo: false, ...over.org }],
    contacts: [{ id: "c", org_id: "o", email: "Pat@Example.com" }],
    opportunities: [{ id: "d", org_id: "o", stage: "proposal_sent", lost_reason: null }],
    proposals: [{ id: "p", org_id: "o", opportunity_id: "d", status: "sent", company_name: "ZZ Co", build_price: 22_500, build_tier: "growth", support_tier: "growth", scope_of_work_text: "Build (Weeks 1-2)\n• One thing", payment_terms: "deposit_payments", deposit_percent: 25, payment_count: 3, client_name: "Pat Example", client_email: "pat@example.com", sent_at: new Date().toISOString(), share_token: "t", share_token_revoked_at: null, share_token_expires_at: null, payment_link: "https://buy.stripe.com/first", monthly_payment_link: null, valid_until: null, stop_token: "stop", kickoff_task_id: null, answered_done_at: null, ...over.proposal }],
  });
async function signed(over: Parameters<typeof world>[0] = {}) {
  const w = world(over);
  await recordProposalAcceptance(w.db, "p", { signedName: "Pat Example", signedTitle: "Owner" });
  await finishAnswer(w.db, "p");
  // The stand-in returns no joined rows, so put them where the queries look.
  for (const r of w.tables.client_payments) Object.assign(r, { organization: w.tables.organizations[0], proposal: w.tables.proposals[0] });
  return { ...w, rows: () => w.tables.client_payments as unknown as ClientPayment[] };
}

test("acceptance: the schedule is made once, with the button for the deposit in the email", async () => {
  const { db, tables, rows } = await signed();
  tables.proposals[0].answered_done_at = null;
  await finishAnswer(db, "p");
  const today = ownerToday();
  assert.deepEqual(rows().map((r) => [r.number, r.label, r.amount, r.due_date]), [[0, "Deposit", 5625, today], [1, "Payment 1 of 3", 5625, addMonths(today, 1)], [2, "Payment 2 of 3", 5625, addMonths(today, 2)], [3, "Payment 3 of 3", 5625, addMonths(today, 3)]]);
  assert.match(JSON.stringify(tables.automated_emails.find((e) => e.kind === "proposal_accepted")!.payload), /Pay deposit/);
});

/** 11 AM Eastern on the day a payment is due, moved by some days. */
const at = (day: string, plus = 0) => Date.parse(`${day}T16:00:00Z`) + plus * DAY;

test("reminders: each sent once, with the monthly link or a promise to send details; the owner hears when it is late", async () => {
  const { db, tables, rows } = await signed();
  await setPaymentPaid(db, rows()[0].id, true, "owner");
  const due = rows()[1].due_date!;
  const kinds = () => tables.automated_emails.map((e) => e.kind as string).filter((k) => /payment/.test(k));
  await queuePaymentReminders(db, settings, at(due, -4));
  assert.deepEqual(kinds(), []);
  await queuePaymentReminders(db, settings, at(due, -3) - 10 * 3_600_000);
  assert.deepEqual(kinds(), [], "nobody is emailed at 1 AM");
  await queuePaymentReminders(db, settings, at(due, -3));
  await queuePaymentReminders(db, settings, at(due, -3) + 300_000);
  tables.proposals[0].monthly_payment_link = "https://buy.stripe.com/monthly";
  await queuePaymentReminders(db, settings, at(due));
  await queuePaymentReminders(db, settings, at(due, 3));
  assert.deepEqual(kinds(), ["payment_reminder_before", "payment_reminder_due", "staff_payment_overdue"]);
  const [before, onDay, late] = tables.automated_emails.filter((e) => /payment/.test(e.kind as string)).map((e) => [e.recipient, JSON.stringify(e.payload)] as [string, string]);
  assert.ok(before[0] === "pat@example.com" && /VERUS will send you the payment details/.test(before[1]) && /\$5,625/.test(before[1]) && !/buy\.stripe\.com/.test(before[1]));
  assert.match(onDay[1], /due today[\s\S]*buy\.stripe\.com\/monthly/);
  assert.equal(late[0], "owner@example.com");

  const key = tables.automated_emails.find((e) => e.kind === "payment_reminder_due")!.dedupe_key as string;
  assert.equal(await paymentReminderStillApplies(db, key), true);
  await setPaymentPaid(db, rows()[1].id, true, "owner");
  assert.equal(await paymentReminderStillApplies(db, key), false, "a retry never goes out after it is paid");
});

test("Stripe sync: marks what arrived, updates the build package, asks only from signing, and unpaid by hand sticks", async () => {
  const { db, tables, rows } = await signed();
  let asked: number | null = null;
  const received = { id: "ch_1", amount: 562_500, amount_refunded: 0, currency: "usd", created: Math.floor(Date.now() / 1000) + 60, paid: true, status: "succeeded", customer: null, billing_details: { email: "PAT@example.com" }, receipt_email: null };
  const sync = () => settleFromStripe(db, async (since) => ((asked = since), [received]));
  assert.equal(await sync(), 1);
  assert.equal(asked, Math.floor(Date.parse(rows()[0].signed_at) / 1000));
  assert.deepEqual(rows().map((r) => r.paid_source), ["stripe", null, null, null]);
  assert.ok(tables.build_packages[0].deposit_paid_at && !tables.build_packages[0].balance_paid_at);
  assert.equal(await sync(), 0, "the same money never settles two payments");
  await setPaymentPaid(db, rows()[0].id, false, "owner");
  assert.equal(await sync(), 0);
  assert.deepEqual([rows()[0].paid_on, tables.build_packages[0].deposit_paid_at], [null, null]);
  for (const r of rows()) await setPaymentPaid(db, r.id, true, "owner");
  assert.ok(tables.build_packages[0].balance_paid_at);
  asked = null;
  await sync();
  assert.equal(asked, null, "nothing owed: Stripe isn't asked");
});

test("a demo company is never chased or matched", async () => {
  const { db, tables, rows } = await signed({ org: { is_demo: true } });
  const before = tables.automated_emails.length;
  await queuePaymentReminders(db, settings, at(rows()[1].due_date!));
  assert.equal(tables.automated_emails.length, before);
  assert.equal(await settleFromStripe(db, async () => assert.fail("Stripe was asked")), 0);
});

test("the plan is fixed once sent, the price once signed; back to draft clears only an unpaid schedule", async () => {
  const sent = world();
  await assert.rejects(updateProposal(sent.db, "p", { paymentCount: 6 }), ProposalError);
  const draft = world({ proposal: { status: "draft", sent_at: null } });
  await updateProposal(draft.db, "p", { depositPercent: 40, paymentCount: 6 });
  assert.deepEqual([draft.tables.proposals[0].deposit_amount, draft.tables.proposals[0].balance_amount], [9000, 13_500]);

  const { db, rows } = await signed();
  await assert.rejects(updateProposal(db, "p", { buildPrice: 1 }), ProposalError);
  await setPaymentPaid(db, rows()[0].id, true, "owner");
  await assert.rejects(returnProposalToDraft(db, "p"), ProposalError);
  await setPaymentPaid(db, rows()[0].id, false, "owner");
  await returnProposalToDraft(db, "p");
  assert.equal(rows().length, 0);
});

test("valid until: 30 days after sending, or the date set by hand", () => {
  assert.equal(validUntil({ valid_until: null, sent_at: null }), null);
  assert.equal(validUntil({ valid_until: null, sent_at: "2026-12-29T15:00:00Z" }), "2027-01-28");
  assert.equal(validUntil({ valid_until: "2027-03-01", sent_at: "2026-12-29T15:00:00Z" }), "2027-03-01");
});
