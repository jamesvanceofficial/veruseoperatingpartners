// Stage 67: the agreement, what the assistant may say and do, the three channels, and the deploy guard.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isPublicPath } from "@/shared/publicPaths";
import { testDb, type Row } from "@/shared/testDb";
import { describe as describeActive, waitForQuiet, whoIsActive } from "../../../scripts/deploy-guard.mjs";
import { detailsOf, finishDraft, getDraftByForm, getDraftByLink, readDraftAnswers, saveDraft } from "../assessments/drafts";
import { isStoppable } from "../automation/email";
import { stopEmails } from "../automation/leads";
import { formatCallTime, zonedToUtc } from "../automation/time";
import { AGREEMENT, AGREEMENT_NOTE, consentColumns, readConsent } from "../qualify/consent";
import { NO_ANSWERS } from "../qualify/rules";
import { history, pickTimes, type Deps } from "./brain";
import { sendFollowUps, sendPickUps } from "./emails";
import { ownWords, readReplies, takeMail, type Mail } from "./inbound";
import { KNOWLEDGE, rulesFor } from "./knowledge";
import type { AskModel, ModelAnswer } from "./model";
import { costOf } from "./model";
import { chatTooMany } from "./rate";
import { asksIdentity, followUpDue, guardReply, handOffReason, identityLine, mayTextNow, PRICE_LINE, sequenceDays, stopRequest, textKeyword } from "./rules";
import { parseAssistantSettings, saveAssistantSettings } from "./settings";
import { countBySource, handBack, reply, takeOver } from "./staff";
import { answerText, sendQueuedTexts, startNewTexts, takeText, textReport } from "./texts";
import { campaignStatus, isFromTwilio, signatureOf, type Fetch } from "./twilio";
import type { AssistantSettings, Conversation, Message } from "./types";
import { openChat, saveDetails, sendChat } from "./web";
import { addMessage, getForLead } from "./store";
import { seal } from "../integrations/secretBox";

delete process.env.RESEND_API_KEY;
delete process.env.ANTHROPIC_API_KEY;
process.env.SUPABASE_SECRET_KEY = "test-only-not-a-real-key-test-only";
globalThis.fetch = () => Promise.reject(new Error("no network in tests"));

const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const id = () => crypto.randomUUID();
const [LEAD, ORG, DEAL, CONTACT] = [id(), id(), id(), id()];
const TOKEN = "lead-token-lead-token-lead";

const S: AssistantSettings = {
  name: "VERUS Assistant", model: "claude-opus-5-6", web_on: true, email_on: true, text_on: true, text_on_at: ago(DAY), text_approved_at: ago(DAY),
  web_opening: "Hi, I'm {name}, James's AI assistant.", email_opening: "I'm {name}, James's AI assistant.", text_opening: "Hi {first}, it's {name} at VERUS Operating Partners.",
  followup_days: [2, 5, 9], max_followups: 3, pickup_on: true, handoff_after: 12, handoff_words: "franchise", daily_cost_cap: 5, daily_message_cap: 300, reply_address: null, reply_address_ok_at: null, replies_checked_at: null,
};
const AUTO: Row = { id: 1, followup_enabled: true, followup_first_days: 1, followup_second_days: 3, followup_third_days: 7, booking_time_zone: "America/New_York", booking_days: [0, 1, 2, 3, 4, 5, 6], booking_start: "09:00:00", booking_end: "17:00:00", missed_send_time: "09:00:00", booking_gap_minutes: 15, booking_notice_hours: 4, block_federal_holidays: false };

function world(lead: Row = {}, deal: Row = {}): Record<string, Row[]> {
  return {
    automation_settings: [{ ...AUTO }],
    assistant_settings: [{ id: 1, ...S }],
    integration_connections: [{ kind: "twilio", username: `AC${"a".repeat(32)}`, header_name: `MG${"b".repeat(32)}`, secret_ciphertext: seal("connection", "c".repeat(32)) }],
    profiles: [{ id: "admin", role: "verus_admin", email: "owner@example.com" }],
    organizations: [{ id: ORG, name: "Acme", type: "prospect", status: "active" }],
    contacts: [{ id: CONTACT, org_id: ORG, email: "pat@example.com", phone: "951 269 7600" }],
    opportunities: [{ id: DEAL, org_id: ORG, stage: "lead", lost_reason: null, ...deal }],
    leads: [{ id: LEAD, org_id: ORG, contact_id: CONTACT, opportunity_id: DEAL, origin: "contact_form", full_name: "Pat Example", company_name: "Acme", email: "pat@example.com", phone_key: "9512697600", business_role: "owner", team_size: "4-10", business_type: "construction", first_source: "Facebook", sorted_at: null, review_reason: null, reviewed_at: null, requalified_at: null, created_at: ago(60_000), consent_at: ago(60_000), time_zone: "America/New_York", booking_token: TOKEN, stop_token: "stop-token-stop-token-stop", conversion_page: "/start", ...lead }],
  };
}

type Step = { text?: string; use?: [name: string, input: Row] };
/** Plays the model's side. Records what it was sent. */
function script(...steps: (Step | Error)[]): AskModel & { seen: Parameters<AskModel>[0][] } {
  const seen: Parameters<AskModel>[0][] = [];
  const ask = async (request: Parameters<AskModel>[0]) => {
    seen.push(structuredClone(request));
    const step = steps.shift();
    if (!step) throw new Error("the test script ran out");
    if (step instanceof Error) throw step;
    const content = [...(step.text ? [{ type: "text", text: step.text, citations: null }] : []), ...(step.use ? [{ type: "tool_use", id: id(), name: step.use[0], input: step.use[1] }] : [])];
    return { content, stop_reason: step.use ? "tool_use" : "end_turn", usage: { input_tokens: 1000, output_tokens: 100 } } as unknown as ModelAnswer;
  };
  return Object.assign(ask, { seen });
}
const deps = (ask: AskModel | null, over: Partial<AssistantSettings> = {}): Deps => ({ ask, settings: { ...S, ...over } });

async function chat(tables: Record<string, Row[]>, known = true) {
  const { db } = testDb(tables);
  const state = (await openChat(db, deps(null), { leadToken: known ? TOKEN : null, page: "/start", timeZone: "America/Chicago" }))!;
  const c = tables.assistant_conversations[0] as unknown as Conversation;
  return { db, state, c, say: (ask: AskModel | null, text: string, over = {}) => sendChat(db, deps(ask, over), state.token, text) };
}
/** A real open time: at least two days out, on the hour, during the day in New York. */
function slot(hour = 11, days = 3): string {
  const at = new Date(Date.now() + days * DAY);
  return zonedToUtc(at.getUTCFullYear(), at.getUTCMonth() + 1, at.getUTCDate(), hour, 0, "America/New_York")!.toISOString();
}
const alerts = (t: Record<string, Row[]>) => (t.assistant_messages ?? []).length;

// ---------- the agreement ----------

test("agreement: not sent unticked, and recorded with time, page and the exact words", () => {
  const now = new Date("2026-12-31T12:00:00Z");
  for (const no of [null, {}, { agreed: false }, { agreed: "true" }, { agreed: 1 }]) assert.equal(readConsent(no as never, now), null);
  const c = readConsent({ agreed: true, page: "/start" }, now)!;
  assert.deepEqual(c, { at: now.toISOString(), page: "/start", text: `${AGREEMENT} ${AGREEMENT_NOTE}` });
  assert.equal(AGREEMENT, "I agree to the Terms and Privacy Policy and to receive texts and emails from VERUS Operating Partners.");
  assert.equal(AGREEMENT_NOTE, "Message and data rates may apply. Message frequency varies. Reply STOP to stop, HELP for help.");
  assert.deepEqual(consentColumns(c), { consent_at: c.at, consent_page: "/start", consent_text: c.text });
  assert.deepEqual(consentColumns(null), {}, "nobody is opted in without it");
});

test("agreement: every public form shows it and every route behind one refuses without it", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const form of ["modules/marketing/LeadForm.tsx", "modules/marketing/ContactForm.tsx", "modules/assessments/QuickScanWizard.tsx", "modules/assistant/ui/ChatDetailsForm.tsx"]) assert.match(read(form), /<AgreementCheckbox/, form);
  for (const route of ["app/api/public/contact/route.ts", "app/api/public/chat/route.ts"]) assert.match(read(route), /AGREEMENT_MISSED[^;]*400/, route);
});

// ---------- what it may say ----------

test("knowledge: no price anywhere, and the locked line is there", () => {
  assert.doesNotMatch(KNOWLEDGE, /[$€£]\s?\d/);
  assert.match(KNOWLEDGE, /We build it\. We fix it\. You run it\./);
  assert.match(rulesFor("VERUS Assistant"), /Never give, hint at or react to a price/);
});

test("replies: prices, invented figures and invented time spans are taken out", () => {
  const say = (reply: string, asked = "hi", sources = KNOWLEDGE) => guardReply(reply, { name: "VERUS Assistant", asked, sources });
  assert.equal(say("Good question. Most builds run $15,000. Want a call?", "how much?"), `${PRICE_LINE} Good question. Want a call?`);
  for (const price of ["About 15k.", "It is 1200 per month.", "Ten thousand dollars or so.", "Around 5 grand."]) assert.equal(say(price), PRICE_LINE, price);
  assert.doesNotMatch(say("We raised sales by 340%. We build what you want built for your company."), /340/);
  assert.doesNotMatch(say("It takes six weeks. We build what you want built for your company."), /six weeks/);
  assert.match(say("The assessment has 20 questions and gives a score out of 100."), /20 questions/);
  assert.match(say("You said 14 trucks, is that right?", "we have 14 trucks", `${KNOWLEDGE}\nwe have 14 trucks`), /14 trucks/);
});

test("identity: asked, it always says it is an AI; it never claims to be James or a person", () => {
  for (const q of ["are you a real person", "Is this a bot?", "are you human?", "am I talking to an AI", "are you James?", "who is this"]) assert.ok(asksIdentity(q), q);
  assert.ok(!asksIdentity("are you able to build an AI for me?"));
  const g = (reply: string) => guardReply(reply, { name: "Ada", asked: "are you a real person?", sources: KNOWLEDGE });
  assert.match(g("Yes, I'm a real person."), /AI assistant/);
  assert.doesNotMatch(g("Yes, I'm a real person."), /I'm a real person/);
  assert.doesNotMatch(g("This is James. I'm an AI assistant."), /This is James/);
  assert.equal(g("I'm Ada, James's AI assistant."), "I'm Ada, James's AI assistant.");
  assert.match(identityLine("Ada"), /I'm Ada, an AI assistant/);
});

test("hand-off words: James, a person, upset, legal, billing, and the owner's own", () => {
  for (const s of ["let me talk to James", "can I speak to a real person", "this is ridiculous", "I will call my lawyer", "I want a refund", "I have a billing question", "do you do franchise work"]) assert.ok(handOffReason(s, "franchise"), s);
  for (const s of ["I want to book a call with James on Tuesday", "our billing is slow and messy", "we lose customers", "can I talk to James tomorrow at 2"]) assert.equal(handOffReason(s, "franchise"), null, s);
});

test("stop requests: words alone, sentences, and what isn't one", () => {
  assert.deepEqual(stopRequest("STOP", "text"), { text: true, email: false });
  assert.deepEqual(stopRequest("unsubscribe", "email"), { text: false, email: true });
  assert.deepEqual(stopRequest("stop texting me", "web"), { text: true, email: false });
  assert.deepEqual(stopRequest("please stop emailing me", "text"), { text: false, email: true });
  assert.deepEqual(stopRequest("take me off your list", "web"), { text: true, email: true });
  for (const no of ["we don't call customers back fast enough", "we stop texting leads after a day", "cancel", "my staff don't answer emails"]) assert.equal(stopRequest(no, "web"), null, no);
});

// ---------- the chat ----------

test("chat: opens with one line, continues for a lead we know, and shows nothing private", async () => {
  const t = world();
  const { state, db } = await chat(t);
  assert.deepEqual(state.lines.map((l) => l.text), ["Hi, I'm VERUS Assistant, James's AI assistant."]);
  assert.equal(state.hasDetails, true);
  assert.deepEqual(Object.keys(state).sort(), ["booked", "closed", "form", "hasDetails", "lines", "name", "token", "waitingForOwner"]);
  const again = (await openChat(db, deps(null), { leadToken: TOKEN }))!;
  assert.equal(again.token, state.token, "another browser with their private link continues it");
  assert.equal(t.assistant_conversations.length, 1);
  assert.equal(t.assistant_conversations[0].source, "Facebook");
});

test("chat: a stranger must give details before anything is booked", async () => {
  const t = world();
  const { say } = await chat(t, false);
  const ask = script({ use: ["book_call", { time_id: slot() }] }, { text: "Please fill in the short form, then I'll offer times." });
  const after = await say(ask, "book me in");
  assert.equal(after.form, true);
  assert.equal(t.call_bookings?.length ?? 0, 0);
  assert.match(JSON.stringify(ask.seen[1].messages.at(-1)), /Not booked/);
});

test("chat: books a real open time in their zone, by the same path as the booking page; then moves and cancels it", async () => {
  const t = world();
  const { say } = await chat(t);
  const [first, second] = [slot(11), slot(15)];
  const book = script({ use: ["find_times", { day: "", part: "any" }] }, { use: ["book_call", { time_id: first }] }, { text: `You're booked for ${formatCallTime(first, "America/Chicago")}.` });
  let state = await say(book, "yes, the first one");
  assert.equal(state.booked, true);
  assert.match(state.lines.at(-1)!.text, /10:00/, "11 in New York is 10 in Chicago");
  const offered = JSON.stringify(book.seen[1].messages.at(-1));
  assert.match(offered, /Open times/);
  assert.match(offered, /Central|C[SD]T/);
  const b = t.call_bookings[0];
  assert.deepEqual([b.starts_at, b.lead_id, b.visitor_time_zone, t.opportunities[0].stage], [first, LEAD, "America/Chicago", "call_booked"]);
  assert.ok(t.automated_emails.some((e) => /booked|confirm/.test(e.kind as string)), "the usual confirmation is queued");
  assert.equal(t.meetings.length, 1);
  assert.ok(t.assistant_conversations[0].booked_at);

  state = await say(script({ use: ["move_call", { time_id: second }] }, { text: "Moved." }), "can we do the afternoon");
  assert.equal(t.call_bookings[0].starts_at, second);
  assert.equal(t.call_bookings.length, 1);
  await say(script({ use: ["cancel_call", {}] }, { text: "Cancelled." }), "please cancel it");
  assert.equal(t.call_bookings[0].status, "cancelled");
  assert.equal(t.assistant_conversations[0].status, "active");
});

test("chat: a time that isn't open is never booked", async () => {
  const t = world();
  const { say } = await chat(t);
  for (const bad of [slot(3), "2020-01-01T15:00:00.000Z", "tomorrow"]) await say(script({ use: ["book_call", { time_id: bad }] }, { text: "That time is gone." }), "that one");
  assert.equal(t.call_bookings?.length ?? 0, 0);
});

test("times: two or three, spread out, and only the part of the day they asked for", () => {
  const slots = [0, 1, 2, 3].flatMap((d) => [9, 10, 13, 16].map((h) => slot(h, 3 + d)));
  const zone = "America/New_York";
  const any = pickTimes(slots, zone, "", "any");
  assert.equal(any.length, 3);
  assert.equal(new Set(any.map((s) => s.slice(0, 10))).size, 3);
  for (const s of pickTimes(slots, zone, "", "afternoon")) assert.ok(Number(new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", hourCycle: "h23" }).format(new Date(s))) >= 12);
  assert.deepEqual(pickTimes(slots, zone, "2020-01-01", "any"), []);
});

test("chat: the details form uses the forms' own rules; an unqualified visitor gets a polite answer and no booking", async () => {
  const t = world();
  const { db, state } = await chat(t, false);
  const base = { phone: "", consent: readConsent({ agreed: true, page: "/start" })!, siteOrigin: "https://example.com", page: "/start", visitId: null, timeZone: "America/Chicago", ref: null };
  const no = await saveDetails(db, deps(script()), state.token, { ...base, fullName: "Sam Worker", companyName: "Elsewhere", email: "sam@example.com", answers: { ...NO_ANSWERS, role: "employee", teamSize: "4-10", businessType: "construction" } as never });
  assert.equal(no.newLead, false);
  assert.equal(no.state.closed, true);
  assert.match(no.state.lines.at(-1)!.text, /can't set up a call/);
  assert.equal(t.assistant_conversations[0].can_book, false);
  const saved = t.leads.find((l) => l.email === "sam@example.com")!;
  assert.deepEqual([saved.origin, saved.consent_page, saved.consent_text], ["chat", "/start", `${AGREEMENT} ${AGREEMENT_NOTE}`]);
  assert.equal(t.contacts.find((c) => c.email === "sam@example.com")!.consent_page, "/start");
});

test("chat: someone who types a known lead's address is not treated as that lead", async () => {
  const t = world();
  const { db, state } = await chat(t, false);
  const { newLead } = await saveDetails(db, deps(script({ text: "Thanks. When suits you?" })), state.token, { phone: "", consent: readConsent({ agreed: true, page: "/start" })!, siteOrigin: "https://example.com", page: "/start", visitId: null, timeZone: null, ref: null, fullName: "Somebody", companyName: "Acme", email: "pat@example.com", answers: { ...NO_ANSWERS, role: "owner", teamSize: "4-10", businessType: "construction" } as never });
  assert.equal(newLead, false);
  assert.equal(t.assistant_conversations[0].verified, false);
  assert.equal(t.leads.length, 1);
  const ask = script({ text: "Hello." });
  await sendChat(db, deps(ask), state.token, "what's my score?");
  assert.doesNotMatch(ask.seen[0].system[1].text, /Facebook|Assessment score/);
});

test("hand-off: James by name, once, with an alert; then it stays quiet", async () => {
  const t = world();
  const { say } = await chat(t);
  const state = await say(script(), "I want to talk to James");
  assert.match(state.lines.at(-1)!.text, /James/);
  assert.deepEqual([t.assistant_conversations[0].status, t.assistant_conversations[0].status_reason], ["needs_you", "They asked for James"]);
  const before = state.lines.length;
  assert.equal((await say(script(), "hello?")).lines.length, before + 1, "only their own message is added");
});

test("hand-off: after twelve messages without a booking, when the model fails, and when it asks to", async () => {
  const t = world();
  const { db, c, say } = await chat(t);
  for (let i = 0; i < 11; i++) await addMessage(db, c, "assistant", "x");
  await say(script(), "and another thing");
  assert.match(t.assistant_conversations[0].status_reason as string, /12 messages without a booking/);
  await handBack(db, c.id);
  assert.equal(t.assistant_conversations[0].status, "active");
  await say(script(new Error("down")), "hello");
  assert.equal(t.assistant_conversations[0].status_reason, "The AI model didn't answer");
  await handBack(db, c.id);
  await say(script({ use: ["hand_off", { reason: "Asked about a merger" }] }), "what about a merger");
  assert.equal(t.assistant_conversations[0].status_reason, "Asked about a merger");
});

test("take over and hand back: the assistant is quiet, the owner's words go out, and only then", async () => {
  const t = world();
  const { db, c, say } = await chat(t);
  await assert.rejects(reply(db, c.id, "Hi"), /Take over first/);
  await takeOver(db, c.id, id());
  const n = (await say(script(), "anyone there?")).lines.length;
  await reply(db, c.id, "James here.");
  assert.deepEqual([t.assistant_messages.length, t.assistant_messages.at(-1)!.sender], [n + 1, "owner"]);
  await handBack(db, c.id);
  const state = await say(script({ text: "Glad to help." }), "thanks");
  assert.equal(state.lines.at(-1)!.text, "Glad to help.");
});

test("a disqualified or Lost business never gets an answer, a chat or a follow-up", async () => {
  for (const [lead, deal] of [[{}, { stage: "lost", lost_reason: "Chose someone else" }], [{ business_role: "employee", sorted_at: ago(1) }, { stage: "lost", lost_reason: "Disqualified: not a business owner or manager" }]] as Row[][]) {
    const t = world({ created_at: ago(2.2 * DAY), consent_at: ago(2.2 * DAY), ...lead }, deal);
    const { db } = testDb(t);
    assert.equal(await openChat(db, deps(null), { leadToken: TOKEN }), null);
    assert.equal(await startNewTexts(db, deps(null, { text_on_at: ago(9 * DAY) })), 0);
    assert.equal(await sendFollowUps(db, deps(script()), new Date()), 0);
    assert.equal(alerts(t), 0);
  }
});

test("caps: a day's cost ends the answers, on the page with a line and elsewhere with the owner told", async () => {
  const t = world();
  const { db, say } = await chat(t);
  t.assistant_usage = [{ id: id(), cost: 5, created_at: new Date().toISOString() }];
  const state = await say(script(), "hi");
  assert.match(state.lines.at(-1)!.text, /stop here for today/);
  await takeText(db, deps(script()), { sid: "SM1", from: "+19512697600", body: "hi", optOutType: null });
  const text = t.assistant_conversations.find((c) => c.channel === "text")!;
  assert.deepEqual([text.status, text.status_reason], ["needs_you", "The daily limit was reached"]);
  assert.ok(costOf("claude-opus-5-6", { input_tokens: 1e6, output_tokens: 1e6 }) === 24);
  assert.ok(costOf("something-new", { input_tokens: 1e6, output_tokens: 0 }) >= 8, "an unknown model counts as a dear one");
});

test("limits: per address and per conversation", async () => {
  const from = (ip: string) => new Request("https://x.test", { headers: { "x-forwarded-for": ip } });
  let refused = 0;
  for (let i = 0; i < 100; i++) refused += Number(chatTooMany(from("192.0.2.1"), "send"));
  assert.equal(refused, 20);
  assert.equal(chatTooMany(from("192.0.2.2"), "send"), false);
  const t = world();
  const { db, c, say } = await chat(t);
  for (let i = 0; i < 40; i++) await addMessage(db, c, "lead", "x");
  await assert.rejects(say(script(), "more"), /a lot of messages/);
});

test("history: starts with them, and the owner's own replies count as ours", () => {
  const m = (sender: string, body: string): Message => ({ sender, body, status: "sent" }) as Message;
  assert.deepEqual(history([m("assistant", "Hi"), m("lead", "Hello"), m("owner", "James here")]).map((x) => x.role), ["user", "assistant", "user", "assistant"]);
});

// ---------- email ----------

test("follow-ups: their own days, never on one of the day 1, 3 and 7 emails, in working hours, never a backlog", () => {
  const zone = "America/New_York";
  const start = "2026-12-01T15:00:00Z";
  const taken = sequenceDays({ start, days: [1, 3, 7], on: true }, [], zone);
  assert.deepEqual([...taken].sort(), ["2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-08", "2026-12-09"]);
  const due = (now: string, sentCount = 0, lastSentAt: string | null = null, sent: number[] = []) => followUpDue({ start, days: [2, 5, 9], max: 3, sentCount, lastSentAt, taken: sequenceDays({ start, days: [1, 3, 7], on: true }, sent, zone), zone, now: new Date(now) });
  assert.equal(due("2026-12-03T16:00:00Z", 0, null, [1]), 1, "day 1 is sent, so day 2 is free");
  assert.equal(due("2026-12-03T16:00:00Z"), null, "day 1 may still go out");
  assert.equal(due("2026-12-04T16:00:00Z", 0, null, [1]), null, "day 3 belongs to the sequence");
  assert.equal(due("2026-12-03T04:00:00Z", 0, null, [1]), null, "not at night");
  assert.equal(due("2026-12-03T16:00:00Z", 0, "2026-12-03T14:00:00Z", [1]), null, "something went out today");
  assert.equal(due("2026-12-20T16:00:00Z"), null, "far too late");
  assert.equal(due("2026-12-10T16:00:00Z", 3), null, "the most is three");
});

test("follow-ups: only to leads who agreed, from the assistant by name, once; a stop ends them", async () => {
  // Noon in New York, two days and a bit after the form.
  const now = new Date(Date.parse(slot(12, 0)));
  const start = new Date(now.getTime() - 2.1 * DAY).toISOString();
  const day1 = { id: id(), kind: "followup_1", lead_id: LEAD, created_at: new Date(now.getTime() - 1.1 * DAY).toISOString(), status: "sent", dedupe_key: "f1" };
  const t = world({ created_at: start, consent_at: start });
  t.automated_emails = [day1];
  const { db } = testDb(t);
  const ask = script({ text: "What takes most of your week?" });
  assert.equal(await sendFollowUps(db, deps(ask), now), 1);
  const mail = t.automated_emails.at(-1)!;
  assert.deepEqual([mail.kind, mail.recipient], ["assistant_followup", "pat@example.com"]);
  const payload = JSON.stringify(mail.payload);
  assert.match(payload, /"fromName":"VERUS Assistant, VERUS Operating Partners"/);
  assert.match(payload, /AI assistant to James Vance/);
  assert.match(payload, /What takes most of your week/);
  assert.equal(await sendFollowUps(db, deps(script()), now), 0, "not twice");
  assert.ok(isStoppable("assistant_followup") && isStoppable("pickup_1"));
  assert.equal(await stopEmails(db, "stop-token-stop-token-stop"), true);
  assert.equal(t.assistant_conversations[0].status, "stopped");

  const old = world({ created_at: start, consent_at: null });
  old.automated_emails = [day1];
  assert.equal(await sendFollowUps(testDb(old).db, deps(script()), now), 0, "a lead from before the checkbox");
});

const Q = [id(), id(), id()];
test("unfinished assessment: answers are kept, two emails with a link that restores them, none once finished", async () => {
  const t = world();
  const { db } = testDb(t);
  assert.equal(readDraftAnswers({ [Q[0]]: 7 }), null);
  const answers = readDraftAnswers({ [Q[0]]: 2, [Q[1]]: 0, [Q[2]]: null })!;
  assert.equal(await saveDraft(db, TOKEN, answers, 3), true);
  assert.equal(await saveDraft(db, "nobody-nobody-nobody-nobody", answers, 3), false);
  const draft = (await getDraftByForm(db, TOKEN))!;
  assert.equal(await sendPickUps(db, true, new Date(Date.now() + 20 * 60_000)), 0, "not before 30 minutes");
  assert.equal(await sendPickUps(db, false, new Date(Date.now() + 31 * 60_000)), 0, "switched off");
  assert.equal(await sendPickUps(db, true, new Date(Date.now() + 31 * 60_000)), 1);
  assert.equal(await sendPickUps(db, true, new Date(Date.now() + 40 * 60_000)), 0, "once");
  assert.equal(await sendPickUps(db, true, new Date(Date.now() + DAY + 60_000)), 1, "and once the next day");
  assert.deepEqual(t.automated_emails.map((e) => e.kind), ["pickup_1", "pickup_2"]);
  assert.match(JSON.stringify(t.automated_emails[0].payload), new RegExp(`/scan/${draft.token}`));
  const back = (await getDraftByLink(db, draft.token))!;
  assert.deepEqual([back.answers, back.position], [answers, 3]);
  assert.equal((await detailsOf(db, back))!.token, TOKEN);
  await finishDraft(db, TOKEN);
  t.automated_emails = [];
  assert.equal(await sendPickUps(db, true, new Date(Date.now() + 31 * 60_000)), 0);
});

test("unfinished assessment: a lead who never agreed gets nothing", async () => {
  const t = world({ consent_at: null });
  const { db } = testDb(t);
  await saveDraft(db, TOKEN, { [Q[0]]: 1 }, 1);
  assert.equal(await sendPickUps(db, true, new Date(Date.now() + 31 * 60_000)), 0);
});

const mail = (over: Partial<Mail> = {}): Mail => ({ id: id(), from: "pat@example.com", to: ["in@x.resend.app"], subject: "Re: hi", text: "Tuesday works\n\nOn Mon, James wrote:\n> hello", automatic: false, at: new Date().toISOString(), ...over });
test("email replies: answered for a lead, our address only, an outreach prospect's sequence ends", async () => {
  assert.equal(ownWords("Yes\r\n> old\n\nOn Tue, Dec 1, 2026 at 9:00 AM VERUS <a@b.co> wrote:\n> x"), "Yes");
  const t = world();
  t.outreach_prospects = [{ id: "p", email: "buyer@corp.test", status: "active" }];
  t.outreach_enrollments = [{ id: "e", prospect_id: "p", campaign_id: "k", status: "active", stop_reason: null }];
  const { db } = testDb(t);
  await takeMail(db, deps(script({ text: "Tuesday it is. Morning or afternoon?" })), mail());
  assert.deepEqual(t.assistant_messages.map((m) => [m.sender, m.body]), [["lead", "Tuesday works"], ["assistant", "Tuesday it is. Morning or afternoon?"]]);
  assert.equal(t.automated_emails.at(-1)!.kind, "assistant_reply");
  await takeMail(db, deps(script()), mail({ automatic: true }));
  assert.equal(t.assistant_messages.length, 2, "an out-of-office is not answered");
  await takeMail(db, deps(script()), mail({ from: "buyer@corp.test" }));
  assert.equal(t.outreach_enrollments[0].status !== "active", true);

  const opened: string[] = [];
  const box = { list: async () => [{ id: "theirs", to: ["someone@other.site"], at: new Date().toISOString() }, { id: "ours", to: ["In@x.resend.app"], at: new Date().toISOString() }], read: async (m: string) => (opened.push(m), mail({ id: m, automatic: true })) };
  assert.equal(await readReplies(db, deps(null, { reply_address: "in@x.resend.app", replies_checked_at: ago(DAY) }), box), 1);
  assert.deepEqual(opened, ["ours"], "another project's mail is never opened");
  assert.ok(t.assistant_settings[0].reply_address_ok_at, "it arrived, so replies may go there");
});

// ---------- texts ----------

type Sent = { url: string; form: URLSearchParams };
function phone(answer: { status?: number; body?: Row } = {}): { send: Fetch; sent: Sent[] } {
  const sent: Sent[] = [];
  const send = (async (url: string, init: RequestInit) => {
    sent.push({ url, form: new URLSearchParams(String(init.body ?? "")) });
    return new Response(JSON.stringify(answer.body ?? { sid: `SM${sent.length}` }), { status: answer.status ?? 201 });
  }) as unknown as Fetch;
  return { send, sent };
}
const NOON = new Date(Date.parse(slot(12, 0)));

test("texts: a first text to a new qualifying lead who agreed, and to nobody else", async () => {
  const later = { consent_at: new Date(NOON.getTime() - 60_000).toISOString() };
  const on = { text_on_at: new Date(NOON.getTime() - 3_600_000).toISOString() };
  const t = world(later);
  t.leads.push({ ...t.leads[0], id: id(), email: "other@example.com" });
  const { db } = testDb(t);
  assert.equal(await startNewTexts(db, deps(null, on), NOON), 1, "two leads with one phone get one text");
  assert.equal(await startNewTexts(db, deps(null, on), NOON), 0, "once");
  const { send, sent } = phone();
  t.assistant_messages.forEach((m) => (m.created_at = NOON.toISOString()));
  assert.equal(await sendQueuedTexts(db, deps(null, on), send, NOON), 1);
  assert.deepEqual([sent[0].form.get("To"), sent[0].form.get("Body"), sent[0].form.get("MessagingServiceSid")], ["+19512697600", "Hi Pat, it's VERUS Assistant at VERUS Operating Partners.", `MG${"b".repeat(32)}`]);
  assert.equal(await sendQueuedTexts(db, deps(null, on), send, NOON), 0);
  await textReport(db, "SM1", "delivered", null);
  assert.equal(t.assistant_messages[0].status, "delivered");

  for (const [why, lead] of Object.entries({ "never agreed": { consent_at: null }, "agreed before texts were on": { consent_at: ago(30 * DAY) }, "no phone": { ...later, phone_key: null }, "role not asked": { ...later, business_role: null }, employee: { ...later, business_role: "employee" }, "added with an API key": { ...later, quiet: true } }))
    assert.equal(await startNewTexts(testDb(world(lead)).db, deps(null, on), NOON), 0, why);
  assert.equal(await startNewTexts(testDb(world(later)).db, deps(null, { ...on, text_on: false }), NOON), 0, "switched off");
  assert.equal(await startNewTexts(testDb(world(later)).db, deps(null, { ...on, text_approved_at: null }), NOON), 0, "not approved");
});

test("texts: quiet hours where they live", async () => {
  const at = (utc: string) => new Date(`2026-12-15T${utc}:00Z`);
  assert.equal(mayTextNow("America/New_York", at("13:00")), true, "8 AM");
  assert.equal(mayTextNow("America/New_York", at("12:59")), false);
  assert.equal(mayTextNow("America/Los_Angeles", at("13:00")), false, "5 AM there");
  assert.equal(mayTextNow("America/New_York", new Date("2026-12-16T01:59:00Z")), true);
  assert.equal(mayTextNow("America/New_York", new Date("2026-12-16T02:00:00Z")), false, "9 PM");
  assert.equal(mayTextNow(null, at("14:00")), false, "zone unknown: it must be fine on both coasts");
  const t = world();
  const { db } = testDb(t);
  t.assistant_conversations = [{ id: LEAD, channel: "text", status: "active", lead_id: LEAD, time_zone: "America/New_York" }];
  t.assistant_messages = [{ id: id(), conversation_id: LEAD, sender: "assistant", body: "x", status: "queued", attempts: 0, attempted_at: null, created_at: slot(23, 0) }];
  const { send, sent } = phone();
  await sendQueuedTexts(db, deps(null), send, new Date(Date.parse(slot(23, 0)) + 60_000));
  assert.equal(sent.length, 0);
  await sendQueuedTexts(db, deps(null), send, new Date(Date.parse(slot(23, 0)) + 10 * 3_600_000));
  assert.equal(sent.length, 1, "it waits for the morning");
});

test("texts: STOP, START and HELP", async () => {
  assert.deepEqual(["Stop", " unsubscribe. ", "START", "unstop", "help", "info", "stop by tomorrow", "yes"].map((w) => textKeyword(w)), ["STOP", "STOP", "START", "START", "HELP", "HELP", null, null]);
  const t = world();
  const { db } = testDb(t);
  const text = (body: string, ask: AskModel = script()) => takeText(db, deps(ask), { sid: id(), from: "+19512697600", body, optOutType: null });
  await text("What do you do?", script({ text: "We build systems and processes. What is slowing you down?" }));
  assert.equal(t.assistant_messages.at(-1)!.status, "queued");
  await text("STOP");
  assert.deepEqual([t.text_stops.map((s) => s.phone_key), t.assistant_conversations[0].status, t.assistant_messages[1].status], [["9512697600"], "stopped", "failed"], "what was waiting is dropped");
  const n = t.assistant_messages.length;
  await text("hello?");
  await text("HELP");
  assert.equal(t.assistant_messages.length, n + 2, "nothing is answered");
  await assert.rejects(takeOver(db, t.assistant_conversations[0].id as string, id()).then(() => reply(db, t.assistant_conversations[0].id as string, "hi")), /asked us to stop/);
  await text("START");
  assert.deepEqual([t.text_stops.length, t.assistant_conversations[0].status], [0, "active"]);
  assert.equal(t.email_stops, undefined, "email goes on");
});

test("texts: a stop in words ends it, one report counts once, and Twilio's refusal is believed", async () => {
  const t = world();
  const { db } = testDb(t);
  const m = { sid: "SMx", from: "+19512697600", body: "please stop texting me", optOutType: null };
  await takeText(db, deps(script()), m);
  await takeText(db, deps(script()), m);
  assert.equal(t.assistant_messages.length, 1);
  assert.equal(t.text_stops.length, 1);

  const u = world();
  const two = testDb(u).db;
  await takeText(two, deps(script({ text: "Hello." })), { ...m, body: "hi" });
  u.assistant_messages.forEach((x) => (x.created_at = NOON.toISOString()));
  await sendQueuedTexts(two, deps(null), phone({ status: 400, body: { code: 21610, message: "unsubscribed" } }).send, NOON);
  assert.equal(u.assistant_messages[1].status, "failed");
  assert.equal(u.text_stops.length, 1);
});

test("texts: with the channel off, a text is kept and handed to the owner, not answered", async () => {
  const t = world();
  const { db } = testDb(t);
  await takeText(db, deps(script(), { text_on: false }), { sid: "S", from: "+19512697600", body: "hi", optOutType: null });
  assert.equal(t.assistant_conversations[0].status, "needs_you");
  assert.equal(t.assistant_messages.length, 1);
  await answerText(db, deps(script(), { text_on: false }), (await getForLead(db, LEAD, "text"))!);
  assert.equal(t.assistant_messages.length, 1);
});

test("twilio: signature, and whether the registration is approved", async () => {
  const params = { CallSid: "CA1234567890ABCDE", Caller: "+14158675309", Digits: "1234", From: "+14158675309", To: "+18005551212" };
  const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
  assert.equal(signatureOf("12345", url, params), "RSOYDt4T1cUTdK1PDd93/VVr8B8=", "the example Twilio publishes");
  assert.ok(isFromTwilio("12345", url, params, "RSOYDt4T1cUTdK1PDd93/VVr8B8="));
  assert.ok(!isFromTwilio("12345", url, { ...params, Digits: "9" }, "RSOYDt4T1cUTdK1PDd93/VVr8B8="));
  assert.ok(!isFromTwilio("12345", url, params, null));
  const account = { sid: "AC", token: "t", service: "MG" };
  for (const [status, ok] of [["VERIFIED", true], ["IN_PROGRESS", false], ["FAILED", false]] as const) assert.equal((await campaignStatus(account, phone({ status: 200, body: { compliance: [{ campaign_status: status }] } }).send)).approved, ok);
  assert.deepEqual(await campaignStatus(account, phone({ status: 200, body: { compliance: [] } }).send), { approved: false, status: "NONE" });
});

// ---------- settings, figures, access ----------

test("settings: checked, and texts only when Twilio is ready", async () => {
  const body = { ...S, followup_days: "2, 5, 9", handoff_words: "" };
  const ok = parseAssistantSettings(body, null);
  assert.ok(ok.ok);
  assert.match((parseAssistantSettings(body, "Connect Twilio first.") as { error: string }).error, /Connect Twilio/);
  for (const bad of [{ name: "James" }, { name: "" }, { followup_days: "5, 2" }, { daily_cost_cap: 0 }, { web_opening: "Hi" }, { text_opening: "Hi, it's {name}" }, { reply_address: "james@verusoperatingpartners.com" }, { handoff_after: 1 }]) assert.equal(parseAssistantSettings({ ...body, ...bad }, null).ok, false, JSON.stringify(bad));
  const t = world();
  await saveAssistantSettings(testDb(t).db, ok.value, { ...S, text_on: false });
  assert.ok(Date.now() - Date.parse(t.assistant_settings[0].text_on_at as string) < 5000, "nobody from before it was switched on is texted");
});

test("figures: chats started and calls booked by source, demo companies left out", () => {
  const row = (over: Row) => ({ channel: "web", source: "Facebook", first_inbound_at: "2026-12-10T12:00:00Z", booked_at: null, ...over }) as never;
  assert.deepEqual(countBySource([row({}), row({ booked_at: "2026-12-11T12:00:00Z" }), row({ source: "Google", first_inbound_at: "2026-11-01T00:00:00Z" }), row({ channel: "text", source: "Google", booked_at: "2026-12-12T00:00:00Z" }), row({ organization: { is_demo: true } })], "2026-12-01T00:00:00Z", "2027-01-01T00:00:00Z"), [{ source: "Facebook", started: 2, booked: 1 }, { source: "Google", started: 0, booked: 1 }]);
});

test("access: signed out and client logins reach none of it", () => {
  const read = (p: string) => readFileSync(new URL(`../../app/${p}`, import.meta.url), "utf8");
  for (const p of ["/conversations", `/conversations/${LEAD}`, "/settings/assistant"]) assert.equal(isPublicPath(p), false, p);
  for (const p of ["/terms", "/privacy"]) assert.equal(isPublicPath(p), true, p);
  for (const p of ["(app)/conversations/page.tsx", "(app)/conversations/[id]/page.tsx"]) assert.match(read(p), /await requireStaffPage\(\);\n/, p);
  assert.match(read("(app)/settings/assistant/page.tsx"), /await requireAdminPage\(\);/);
  assert.match(read("api/assistant/settings/route.ts"), /handle\(request, "owner"/);
  assert.equal(read("api/assistant/conversations/[id]/route.ts").match(/handle\(request, "staff"/g)!.length, 2);
  const sql = readFileSync(new URL("../../../supabase/migrations/0077_assistant_consent_stage67.sql", import.meta.url), "utf8");
  assert.doesNotMatch(sql, /for (insert|update|delete|all)\b/i, "no login may write these tables");
  assert.doesNotMatch(sql, /using \(true\)/i);
});

// ---------- the deploy guard ----------

test("deploy guard: waits while someone is active, every 30 seconds, at most ten minutes", async () => {
  const said: string[] = [];
  const slept: number[] = [];
  const o = { say: (s: string) => void said.push(s), sleep: async (ms: number) => void slept.push(ms) };
  const answers = [{ assessments: 1, chats: 2 }, { assessments: 1, chats: 0 }, { assessments: 0, chats: 0 }];
  assert.deepEqual(await waitForQuiet(async () => answers.shift()!, o), { quiet: true, waited: 60_000, active: { assessments: 0, chats: 0 } });
  assert.deepEqual(slept, [30_000, 30_000]);
  assert.match(said[0], /1 on the free assessment, 2 in a chat/);
  slept.length = 0;
  const full = await waitForQuiet(async () => ({ assessments: 0, chats: 1 }), o);
  assert.deepEqual([full.quiet, full.waited, slept.length], [false, 600_000, 20]);
  assert.match(said.at(-1)!, /Still active: 1 in a chat/);
  assert.equal((await waitForQuiet(async () => { throw new Error("no answer"); }, o)).quiet, false, "it never stops a deploy");
  assert.equal(describeActive({ assessments: 0, chats: 0 }), "nobody");
});

test("deploy guard: only the last three minutes count", async () => {
  const { db } = testDb({
    assessment_drafts: [{ id: 1, finished_at: null, last_answer_at: ago(60_000) }, { id: 2, finished_at: null, last_answer_at: ago(4 * 60_000) }, { id: 3, finished_at: ago(1), last_answer_at: ago(1) }],
    funnel_events: [{ person_id: "a", step: "question_answered", occurred_at: ago(1000) }, { person_id: "a", step: "question_answered", occurred_at: ago(2000) }],
    assistant_messages: [{ conversation_id: "c", sender: "lead", created_at: ago(1000) }, { conversation_id: "d", sender: "assistant", created_at: ago(1000) }],
  });
  assert.deepEqual(await whoIsActive(db), { assessments: 1, chats: 1 });
});

