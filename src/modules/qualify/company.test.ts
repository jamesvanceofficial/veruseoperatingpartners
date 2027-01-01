// Stage 62: business type and website, the /contact rule, someone who writes again, and the review step.
import assert from "node:assert/strict";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { captureLead, isStillWaiting, needsReview, type Lead } from "../automation/leads";
import { nextAction, passesFilter } from "../marketingOps/leadStatus";
import type { MarketingLead } from "../marketingOps/types";
import { disqualify, DisqualifyError, isTurnedAway, sortLead } from "../opportunities/disqualify";
import { approveLead, queueReviewAlert } from "../opportunities/review";
import { adLine, leadFacts } from "./leadFacts";
import { attachForm, findRepeat, type Form } from "./repeat";
import { answerProblems, businessTypeLabel, industryFrom, isWebAddress, NO_ANSWERS, phoneKey, readAnswers, repeatRule, stillWrong, tidyWebsite, type Answers } from "./rules";

delete process.env.RESEND_API_KEY;
const OWNER: Answers = { role: "owner", teamSize: "6-20", businessType: "construction", businessTypeOther: null, website: "https://acme.com" };

test("business type is required, and Other needs a few words", () => {
  const base = { role: "owner", teamSize: "1" };
  assert.ok(answerProblems({ ...base, businessType: null }).businessType);
  assert.ok(answerProblems({ ...base, businessType: "Trades" }).businessType);
  assert.deepEqual(answerProblems({ ...base, businessType: "retail" }), {});
  for (const other of [null, "", "  ", "7", "!!"]) assert.ok(answerProblems({ ...base, businessType: "other", businessTypeOther: other }).businessTypeOther, String(other));
  assert.deepEqual(answerProblems({ ...base, businessType: "other", businessTypeOther: "Dog grooming" }), {});
  assert.deepEqual(answerProblems({ role: "none" }), {}, "nobody without a business is asked about one");
  assert.deepEqual(stillWrong({ businessType: "x" }, { ...NO_ANSWERS, role: "owner" }), { businessType: "Choose the kind of business." }, "team size isn't complained about before they press the button");
});

test("the server reads the same rules, for every form", () => {
  const read = (body: object) => readAnswers(body, "Pat Example", "Acme");
  assert.deepEqual(read({ role: "owner", teamSize: "2-5", businessType: "other", businessTypeOther: "  Dog \n grooming ", website: "acme.com/" }), {
    answers: { role: "owner", teamSize: "2-5", businessType: "other", businessTypeOther: "Dog grooming", website: "https://acme.com" },
  });
  assert.deepEqual(read({ role: "manager", teamSize: "1", businessType: "retail", businessTypeOther: "left over", website: "" }), { answers: { role: "manager", teamSize: "1", businessType: "retail", businessTypeOther: null, website: null } });
  assert.deepEqual(read({ role: "none", teamSize: "1", businessType: "retail", website: "acme.com" }), { answers: { ...NO_ANSWERS, role: "none" } });
  assert.ok("problem" in read({ role: "owner", teamSize: "1", businessType: null }));
  assert.ok("problem" in read({ role: "owner", teamSize: "1", businessType: "other" }));
  assert.ok("answers" in read({ role: "owner", teamSize: "1" }), "a page opened before the question existed still gets through");
});

test("website: tidied up, or kept as a page name", () => {
  const cases: [unknown, string | null][] = [
    ["  RBLSafety.com/ ", "https://rblsafety.com"],
    ["www.acme.com", "https://www.acme.com"],
    ["HTTP://Acme.com/About/", "http://acme.com/About"],
    ["https://acme.com/?utm_source=fb&id=7&fbclid=abc#top", "https://acme.com/?id=7"],
    ["m.facebook.com/AcmeRoofing?ref=share", "https://www.facebook.com/AcmeRoofing"],
    ["fb.com/acme", "https://www.facebook.com/acme"],
    ["facebook.com/profile.php?id=100&mibextid=z", "https://www.facebook.com/profile.php?id=100"],
    ["@acme.roofing", "https://www.facebook.com/acme.roofing"],
    ["Acme   Roofing  of Hemet", "Acme Roofing of Hemet"],
    ["St. Mary's", "St. Mary's"],
    ["pat@acme.com", "pat@acme.com"],
    ["javascript:alert(1)", "javascript:alert(1)"],
    ["", null], ["  ", null], ["N/A", null], ["none", null], ["--", null], [undefined, null], [42, null],
  ];
  for (const [typed, saved] of cases) assert.equal(tidyWebsite(typed), saved, String(typed));
  assert.ok(tidyWebsite("a".repeat(900))!.length <= 200);
  assert.deepEqual(["https://acme.com", "javascript:alert(1)", "Acme Roofing", null].map(isWebAddress), [true, false, false, false], "only an address becomes a link");
});

test("labels: Other shows their own words, and the company's industry is just those words", () => {
  assert.equal(businessTypeLabel("other", "Dog grooming"), "Other: Dog grooming");
  assert.equal(businessTypeLabel("security"), "Security and safety");
  assert.equal(businessTypeLabel(null), null);
  assert.equal(industryFrom({ businessType: "other", businessTypeOther: "Dog grooming" }), "Dog grooming");
  assert.equal(industryFrom(OWNER), "Construction and contracting");
});

test("phone numbers match however they were typed, and made-up ones match nobody", () => {
  assert.equal(phoneKey("+1 (951) 269-7600"), "9512697600");
  assert.equal(phoneKey("951.269.7600"), "9512697600");
  for (const no of ["", null, "269-7600", "0000000000", "1111111111", "1234567890"]) assert.equal(phoneKey(no), null, String(no));
});

test("the rule: in play is kept as one lead, turned away and now qualifying is reviewed", () => {
  assert.equal(repeatRule([], "owner"), "new");
  assert.equal(repeatRule(["disqualified"], "owner"), "review");
  assert.equal(repeatRule(["disqualified"], "manager"), "review");
  assert.equal(repeatRule(["disqualified"], "employee"), "new");
  assert.equal(repeatRule(["disqualified"], null), "new");
  assert.equal(repeatRule(["disqualified", "live"], "owner"), "attach");
  assert.equal(repeatRule(["disqualified", "review"], "owner"), "attach");
  assert.equal(repeatRule(["live"], "employee"), "attach");
});

// "l" is a lead already here.
const world = (over: Row = {}, deal: Row = {}): Record<string, Row[]> => ({
  profiles: [{ id: "admin", role: "verus_admin", email: "owner@example.com" }],
  organizations: [{ id: "o", type: "prospect", status: "active", industry: null, website: null, business_role: null, team_size: null }],
  contacts: [{ id: "c", org_id: "o", email: "pat@example.com", phone: null }],
  opportunities: [{ id: "d", org_id: "o", stage: "lead", lost_reason: null, ...deal }],
  leads: [{ id: "l", org_id: "o", contact_id: "c", opportunity_id: "d", full_name: "Pat Example", company_name: "Acme", email: "pat@example.com", phone_key: "9512697600", business_role: "owner", team_size: null, business_type: null, website: null, sorted_at: null, review_reason: null, reviewed_at: null, requalified_at: null, created_at: "2026-12-20T12:00:00.000Z", booking_token: "secret-secret-secret-secret", stop_token: "stop", origin: "contact_form", ...over }],
});
const lost = { stage: "lost", lost_reason: "Disqualified: not a business owner or manager" };
const form = (over: Partial<Form> = {}): Form => ({ origin: "contact_form", fullName: "Pat E", companyName: "Acme Two", email: "Pat@Example.com", phone: "951 269 7600", answers: OWNER, message: "Too many calls", visitId: null, ...over });

test("a repeat form is recognized by email first, then by phone", async () => {
  const { db } = testDb(world());
  assert.equal((await findRepeat(db, { email: " PAT@example.com", phone: "", role: "owner" })).decision, "attach");
  assert.equal((await findRepeat(db, { email: "new@example.com", phone: "+1 951-269-7600", role: "owner" })).decision, "attach");
  assert.equal((await findRepeat(db, { email: "new@example.com", phone: "951-269-7601", role: "owner" })).decision, "new");
});

test("turned away by email is reviewed, even when the phone belongs to a lead in play", async () => {
  const t = world({}, lost);
  t.opportunities.push({ id: "d2", stage: "lead", lost_reason: null });
  t.leads.push({ ...t.leads[0], id: "l2", email: "boss@example.com", opportunity_id: "d2" });
  const repeat = await findRepeat(testDb(t).db, { email: "pat@example.com", phone: "951-269-7600", role: "owner" });
  assert.equal(repeat.decision, "review");
  assert.match(repeat.reviewReason!, /email was used before by Pat Example, Acme.*not a business owner or manager.*Owner or partner/);
});

test("lost for any other reason is still the same lead", async () => {
  const repeat = await findRepeat(testDb(world({}, { stage: "lost", lost_reason: "Chose someone else" })).db, { email: "pat@example.com", phone: "", role: "owner" });
  assert.equal(repeat.decision, "attach");
});

test("attaching: no second lead, blanks filled, nothing on file replaced, the private link stays private", async () => {
  const { db, tables } = testDb(world({ team_size: "51+" }));
  const submission = await attachForm(db, tables.leads[0] as unknown as Lead, form());
  assert.deepEqual([tables.leads.length, tables.organizations.length, tables.opportunities.length, tables.lead_submissions.length], [1, 1, 1, 1]);
  assert.notEqual(submission.token, tables.leads[0].booking_token);
  assert.deepEqual([tables.leads[0].company_name, tables.leads[0].team_size, tables.leads[0].business_type, tables.leads[0].website], ["Acme", "51+", "construction", "https://acme.com"]);
  assert.deepEqual([tables.organizations[0].industry, tables.organizations[0].website, tables.contacts[0].phone], ["Construction and contracting", "https://acme.com", "951 269 7600"]);
});

test("attaching: an answer that doesn't qualify never turns away someone in play, and a client's record isn't touched", async () => {
  const t = world({ business_role: null });
  t.organizations[0].type = "active_client";
  const { db, tables } = testDb(t);
  await attachForm(db, tables.leads[0] as unknown as Lead, form({ answers: { ...OWNER, role: "employee" } }));
  assert.equal(tables.leads[0].business_role, null);
  await attachForm(db, tables.leads[0] as unknown as Lead, form());
  assert.equal(tables.organizations[0].industry, null);
});

const waiting = () => world({ review_reason: "Used before.", created_at: new Date().toISOString() });

test("waiting for review: no email, no sorting, no follow-up, and one alert to the owner", async () => {
  const t = waiting();
  t.email_stops = [{ email: "pat@example.com", reason: "role" }];
  const { db, tables } = testDb(t);
  const lead = tables.leads[0] as unknown as Lead;
  assert.equal(needsReview(lead), true);
  await sortLead(db, lead);
  assert.equal(tables.email_stops.length, 1, "their old stop stays");
  assert.equal(await isTurnedAway(db, lead), true);
  assert.equal(await isStillWaiting(db, lead), false);
  const facts = leadFacts({ fullName: "Pat", companyName: "Acme", email: "pat@example.com", phone: "", answers: OWNER }, "Facebook: a");
  assert.ok(await queueReviewAlert(db, lead, facts));
  assert.equal(await queueReviewAlert(db, lead, facts), null, "never twice");
  assert.deepEqual(tables.automated_emails.map((e) => [e.audience, e.recipient]), [["staff", "owner@example.com"]]);
  assert.match((tables.automated_emails[0].payload as { text: string }).text, /Used before\./);
  assert.equal(tables.opportunities[0].stage, "lead", "it stays in the pipeline");
});

test("approve: a normal qualified lead from today, once", async () => {
  const t = waiting();
  t.email_stops = [{ email: "pat@example.com", reason: "role" }];
  const { db, tables } = testDb(t);
  const { emailId } = await approveLead(db, "l");
  assert.ok(emailId);
  assert.deepEqual(tables.automated_emails.map((e) => e.kind), ["instant_reply"]);
  assert.equal(tables.email_stops.length, 0);
  assert.ok(tables.leads[0].requalified_at);
  assert.equal(await isTurnedAway(db, tables.leads[0] as unknown as Lead), false);
  await assert.rejects(approveLead(db, "l"), DisqualifyError);
});

test("disqualify settles a review too", async () => {
  const { db, tables } = testDb(waiting());
  await disqualify(db, { leadId: "l" }, "same person", "staff");
  assert.equal(tables.opportunities[0].stage, "lost");
  assert.ok(tables.leads[0].reviewed_at);
  await assert.rejects(approveLead(db, "l"), DisqualifyError);
});

test("a new lead carries all its company info", async () => {
  const { db, tables } = testDb(world());
  await captureLead(db, { orgId: "o", origin: "contact_form", fullName: "Sam", email: "Sam@example.com", companyName: "B", phone: "(951) 555-0123", visitId: null, page: "/contact", answers: { ...OWNER, businessType: "other", businessTypeOther: "Dog grooming" } });
  const { business_role, team_size, business_type, business_type_other, website, phone_key, review_reason } = tables.leads[1];
  assert.deepEqual([business_role, team_size, business_type, business_type_other, website, phone_key, review_reason], ["owner", "6-20", "other", "Dog grooming", "https://acme.com", "9515550123", null]);
});

test("Marketing: a lead in review is neither qualified nor disqualified, and nothing is scheduled", () => {
  const s = { reminders_enabled: true, reminder_first_hours: 24, reminder_second_hours: 1, followup_enabled: true, followup_first_days: 1, followup_second_days: 3, followup_third_days: 7 };
  const lead = { opportunityId: "d", stage: "lead", disqualified: false, reviewReason: "x", hasNewer: false, stopped: false, bookings: [], emails: [], steps: {}, createdAt: "2026-12-20T00:00:00Z", requalifiedAt: null } as unknown as MarketingLead;
  const now = Date.parse("2026-12-20T01:00:00Z");
  assert.deepEqual(["", "qualified", "disqualified", "review"].map((f) => passesFilter(lead, f)), [true, false, false, true]);
  assert.equal(nextAction(lead, s, now).label, "None. They need your review.");
});

test("alerts open with the company block, in order, and name the ad", () => {
  const p = { fullName: "Pat", companyName: "Acme", email: "pat@example.com", phone: "", answers: OWNER };
  assert.deepEqual(leadFacts(p, "x").map(([k]) => k), ["Name", "Company", "Role", "Team size", "Business type", "Website", "Phone", "Email", "Came from"]);
  assert.equal(leadFacts({ ...p, answers: { ...NO_ANSWERS, role: "none" } }, "x")[4][1], "No business");
  const tags = { first_source: "Facebook", utm_source: "facebook", utm_campaign: "vop", utm_term: "12", utm_content: "34" };
  assert.equal(adLine(tags), "Facebook. Campaign: Name not loaded yet. Ad: Name not loaded yet");
  assert.equal(adLine(tags, [{ key: "9", tag: "vop", kind: "campaign", name: "VOP Leads" }, { key: "12", tag: null, kind: "ad_set", name: "Jobs getting lost" }]), "Facebook. Campaign: VOP Leads. Ad: Jobs getting lost");
  assert.equal(adLine({ first_source: "Google", utm_source: null, utm_campaign: null, utm_term: null, utm_content: null }), "Not from an ad (Google)");
  assert.equal(adLine(null), "Not recorded");
});
