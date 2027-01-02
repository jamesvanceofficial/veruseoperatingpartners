// Stage 70 against a real, empty, throwaway database (migrations applied): the path, the follow-up plans,
// phone calls and the thread, with Twilio, Resend and the model played by this file. Only accepts this machine.
//   FLOWS_DB_URL=http://127.0.0.1:... FLOWS_DB_KEY=... npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Deps } from "@/modules/assistant/brain";
import type { ModelAnswer, ModelRequest } from "@/modules/assistant/model";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { addMessage, startConversation } from "@/modules/assistant/store";
import type { Lead } from "@/modules/automation/leads";
import { listBilling } from "@/modules/billing/data";
import { getLines, getScript, getFacts, saveSheet, saveWords } from "@/modules/callScript/data";
import { getTries, recordOutcome } from "@/modules/callScript/outcomes";
import { getOpenSlots } from "@/modules/automation/booking";
import { getAutomationSettings } from "@/modules/automation/settings";
import { callStep, getCall, incomingCall, nameCaller, startCall } from "@/modules/calls/calls";
import { finishCalls } from "@/modules/calls/job";
import { getTodayNumbers, listNeeds } from "@/modules/dashboard/needs";
import { getFollowUps } from "@/modules/dashboard/numbers";
import { approveMessage, changePlan, getLeadPlans, listPlans, pauseLead, planResults, skipStep, type Message } from "@/modules/followups/data";
import { runFollowUps } from "@/modules/followups/runner";
import { finishStart, saveStart, type StartForm } from "@/modules/leadForm/starts";
import { takeLead } from "@/modules/qualify/intake";
import { AGREEMENT_MISSED, readConsent } from "@/modules/qualify/consent";
import { formCounts } from "@/modules/marketingOps/formFunnel";
import { getReport } from "@/modules/marketingOps/data";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { listBusinesses } from "@/modules/opportunities/pipeline";
import { seal } from "@/modules/integrations/secretBox";
import { getBusiness } from "@/modules/opportunities/pipeline";
import { moveToStep, reconcilePath, transitionStage } from "@/modules/opportunities/stageTransition";
import { listEvents, moveWords } from "@/modules/organizations/timeline";
import { addNote, giveBack, markAnswered, readKey, take } from "@/modules/thread/actions";
import { countThreads, getThreadRow, listItems } from "@/modules/thread/data";
import { callFlows } from "./flows.calls";
import { listFlows } from "./flows.lists";
import { wholeFetch } from "./supabase/wholeFetch";

const { FLOWS_DB_URL: url, FLOWS_DB_KEY: key } = process.env;
const here = Boolean(url && key && /^http:\/\/127\.0\.0\.1:/.test(url));
const skip = here ? false : "needs an empty throwaway database on this machine (FLOWS_DB_URL, FLOWS_DB_KEY)";
process.env.SUPABASE_SECRET_KEY = "test-only-not-a-real-key-test-only";
process.env.RESEND_API_KEY = "test";
process.env.LEAD_NOTIFICATION_FROM = "COMPASS <test@example.com>";
process.env.LEAD_NOTIFICATION_TO = "owner@example.com";

const mails: { to: string; subject: string }[] = [];
const twilio: { url: string; form: URLSearchParams }[] = [];
const real = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const to = input instanceof Request ? input.url : String(input);
  if (to.startsWith("https://api.resend.com/")) {
    const body = JSON.parse(String(init?.body)) as { to: string | string[]; subject: string };
    mails.push({ to: String(body.to), subject: body.subject });
    return new Response(JSON.stringify({ id: crypto.randomUUID() }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (here && to.startsWith(url!)) return real(input, init);
  throw new Error(`no network in tests: ${to}`);
}) as typeof fetch;
const phone = (async (input: RequestInfo | URL, init?: RequestInit) => {
  twilio.push({ url: String(input), form: new URLSearchParams(String(init?.body)) });
  return new Response(JSON.stringify({ sid: `CA${String(twilio.length).padStart(32, "0")}` }), { status: 201 });
}) as typeof fetch;

const db: SupabaseClient = here ? createClient(url!, key!, { auth: { persistSession: false }, global: { fetch: wholeFetch as typeof fetch } }) : (null as never);
const ok = <T,>({ data, error }: { data: unknown; error: unknown }): T => {
  assert.equal(error, null);
  return data as T;
};
const DAY = 86_400_000;
const seen: ModelRequest[] = [];
const ask = (text: string) => async (r: ModelRequest) => {
  seen.push(r);
  return { content: [{ type: "text", text, citations: null }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } } as unknown as ModelAnswer;
};
let n = 0;
type Made = { org: string; deal: string; lead: Lead; email: string };
async function person(over: Record<string, unknown> = {}): Promise<Made> {
  const i = ++n;
  const email = `zz70-${i}@example.com`;
  const org = ok<{ id: string }>(await db.from("organizations").insert({ name: `ZZ Flow ${i}`, type: "prospect", status: "active" }).select("id").single()).id;
  const contact = ok<{ id: string }>(await db.from("contacts").insert({ org_id: org, full_name: `Pat ${i}`, email, phone: `(305) 555-${String(1000 + i)}`, is_primary: true }).select("id").single()).id;
  const deal = ok<{ id: string }>(await db.from("opportunities").insert({ org_id: org, name: `ZZ Flow ${i}`, stage: "lead", primary_contact_id: contact }).select("id").single()).id;
  const lead = ok<Lead>(await db.from("leads").insert({ org_id: org, contact_id: contact, opportunity_id: deal, origin: "contact_form", full_name: `Pat ${i}`, email, company_name: `ZZ Flow ${i}`, booking_token: `booking-token-zz70-${i}-padding`, stop_token: `stop-token-zz70-${i}-padding-x`, business_role: "owner", team_size: "2-5", phone_key: `305555${1000 + i}`, sorted_at: new Date().toISOString(), consent_at: new Date().toISOString(), consent_page: "/start", ...over }).select("*").single());
  return { org, deal, lead, email };
}
const step = async (p: Made) => (await getBusiness(db, p.org))!.step;
const history = async (p: Made) => ok<{ from_step: number | null; to_step: number; automatic: boolean; reason: string | null }[]>(await db.from("opportunity_stage_history").select("from_step, to_step, automatic, reason").eq("opportunity_id", p.deal).order("changed_at"));
const messages = async (p: Made) => ok<(Message & { step: { day: number } })[]>(await db.from("followup_messages").select("*, step:followup_steps(day)").eq("lead_id", p.lead.id).order("due_at"));
const enrollment = async (p: Made, plan: string) => (await getLeadPlans(db, p.lead.id)).find((x) => x.plan.key === plan)!.enrollment;
/** Noon in New York, some days from now: inside the hours, whatever the clock says. */
const noon = (days: number) => {
  const d = new Date(Date.now() + days * DAY);
  return Date.parse(`${d.toISOString().slice(0, 10)}T17:00:00Z`);
};

test("flows", { skip }, async (t) => {
  const settings = await getAssistantSettings(db);
  const deps = (text: string | null): Deps => ({ ask: text === null ? null : ask(text), settings });
  const staff = null as unknown as string;

  await t.test("the path moves by itself, only forward, and a person's choice stands", async () => {
    const p = await person();
    assert.equal(await step(p), 1);
    await transitionStage(db, p.deal, "lead", "assessment_finished", null, { automatic: true, reason: "they finished it" });
    assert.equal(await step(p), 2);
    const proposal = ok<{ id: string }>(await db.from("proposals").insert({ org_id: p.org, opportunity_id: p.deal, status: "sent", company_name: "ZZ", build_price: 1000, stop_token: `proposal-stop-zz70-${n}-xx`, sent_at: new Date().toISOString() }).select("id").single()).id;
    await reconcilePath(db);
    assert.equal(await step(p), 4);
    ok(await db.from("client_payments").insert({ org_id: p.org, proposal_id: proposal, number: 0, label: "Deposit", amount: 500, signed_at: new Date().toISOString(), paid_on: new Date().toISOString().slice(0, 10), marked_at: new Date().toISOString() }));
    await reconcilePath(db);
    const paid = (await getBusiness(db, p.org))!;
    assert.deepEqual([paid.step, paid.stage, paid.type], [5, "client", "active_client"]);
    const build = ok<{ id: string }>(await db.from("build_packages").insert({ org_id: p.org, opportunity_id: p.deal, tier: "growth", status: "in_progress", price: 1000 }).select("id").single()).id;
    await reconcilePath(db);
    assert.equal(await step(p), 6);
    ok(await db.from("build_packages").update({ status: "complete", updated_at: new Date().toISOString() }).eq("id", build));
    await reconcilePath(db);
    assert.equal(await step(p), 7);
    assert.equal(await reconcilePath(db), 0, "nothing twice");
    assert.deepEqual((await history(p)).map((h) => [h.from_step, h.to_step]), [[1, 2], [2, 4], [4, 5], [5, 6], [6, 7]]);
    await moveToStep(db, p.deal, 3, staff);
    await reconcilePath(db);
    assert.equal(await step(p), 3, "what happened before James moved it doesn't move it again");
    const last = (await history(p)).at(-1)!;
    assert.deepEqual([last.from_step, last.to_step, last.automatic], [7, 3, false]);
    await transitionStage(db, p.deal, "call_booked", "lost", staff, { reason: "no budget" });
    assert.deepEqual([(await getBusiness(db, p.org))!.step, (await getBusiness(db, p.org))!.place], [3, "lost"], "Lost keeps its step");
    const events = (await listEvents(db, p.org, true, 1)).rows;
    assert.ok(events.some((e) => e.kind === "payment"));
    assert.ok(events.filter((e) => e.kind === "move").every((e) => !/undefined|null/.test(moveWords(e.title!))));
    assert.deepEqual([...events].sort((a, b) => a.at.localeCompare(b.at)).map((e) => e.id).length, events.length);
    assert.ok(!(await listEvents(db, p.org, false, 1)).rows.some((e) => /Stripe/.test(e.title ?? "")));
  });

  await t.test("follow-ups: nothing while paused, asks first, goes out once, and ends on an answer", async () => {
    const at = (days: number) => new Date(noon(-days) - 3_600_000).toISOString();
    const a = await person({ consent_at: at(1), created_at: at(1) });
    const noBox = await person({ consent_at: null, created_at: at(1) });
    const plans = await listPlans(db);
    const [first, drip] = [plans.find((x) => x.key === "new_lead")!, plans.find((x) => x.key === "drip")!];
    assert.ok(plans.every((x) => !x.on_at && x.send_mode === "ask"), "both ship paused, and ask first");
    await runFollowUps(db, deps("Hello there."), noon(0));
    assert.equal((await messages(a)).length, 0);

    await changePlan(db, first.id, { on: true });
    await runFollowUps(db, deps("What takes most of your week?"), noon(0));
    let [m] = await messages(a);
    assert.deepEqual([m.state, m.kind, m.step.day, m.body], ["waiting", "email", 1, "What takes most of your week?"]);
    assert.equal(mails.length, 0, "nothing goes out before James says so");
    assert.match(JSON.stringify(seen.at(-1)), /invite them to book a free call/);
    assert.equal((await messages(noBox)).length, 0, "no agreement, no contact");
    assert.ok((await listNeeds(db, 1)).rows.some((x) => x.button === "Read and approve"));

    await approveMessage(db, m.id, staff, { body: "Edited by James.", subject: "A question" });
    await Promise.all([runFollowUps(db, deps("x"), noon(0)), runFollowUps(db, deps("x"), noon(0))]);
    await runFollowUps(db, deps("x"), noon(0));
    [m] = await messages(a);
    assert.equal(m.state, "sent");
    assert.deepEqual(mails.filter((x) => x.to === a.email), [{ to: a.email, subject: "A question" }], "once, whatever runs at the same time");
    const sent = ok<{ dedupe_key: string }[]>(await db.from("automated_emails").select("dedupe_key").eq("lead_id", a.lead.id));
    assert.deepEqual(sent.map((s) => s.dedupe_key), [`followup_1:${a.lead.id}`], "under the old email's own name, so the two can't both go");

    await runFollowUps(db, deps("x"), noon(1));
    assert.match((await messages(a))[1].reason!, /Texts are switched off|Connect Twilio/, "the text step says why it didn't go");
    const thread = await listItems(db, a.org);
    assert.ok(thread.rows.some((r) => r.kind === "email" && /Edited by James/.test(r.body ?? "")), "and it shows in the thread");

    const c = ok<{ id: string }[]>(await db.from("assistant_conversations").select("id").eq("lead_id", a.lead.id).eq("channel", "email"));
    await addMessage(db, { ...(ok(await db.from("assistant_conversations").select("*").eq("id", c[0].id).single()) as object) } as never, "lead", "Yes, call me.");
    await runFollowUps(db, deps("x"), noon(2));
    const e = (await enrollment(a, "new_lead"))!;
    assert.deepEqual([e.status, e.outcome, e.stop_reason], ["stopped", "replied", "They replied"]);
    assert.deepEqual([...(await planResults(db)).entries()].find(([id]) => id === first.id)![1], { active: 0, waiting: 0, sent: 1, replied: 1, booked: 0 });

    // On by itself, with every way it can end.
    await changePlan(db, first.id, { send_mode: "auto" });
    const early = new Date(noon(-1) - 12 * 3_600_000).toISOString();
    const waiting = () => person({ consent_at: early, created_at: early });
    const [booked, lost, stopped, paused, skipped, sameDay] = [await waiting(), await waiting(), await waiting(), await waiting(), await waiting(), await waiting()];
    ok(await db.from("automated_emails").insert({ dedupe_key: `followup_1:${sameDay.lead.id}`, kind: "followup_1", audience: "visitor", org_id: sameDay.org, lead_id: sameDay.lead.id, recipient: sameDay.email, subject: "old", payload: {}, status: "sent", expires_at: new Date().toISOString() }));
    const night = Date.parse(`${new Date(noon(0)).toISOString().slice(0, 10)}T08:00:00Z`);
    await runFollowUps(db, deps("Hi."), night);
    assert.equal(mails.filter((x) => x.to === lost.email).length, 0, "not at 3 in the morning");
    await pauseLead(db, (await enrollment(paused, "new_lead"))!.id, true);
    const skippedRow = (await messages(skipped))[0];
    await skipStep(db, skippedRow.enrollment_id, skippedRow.step_id);
    await runFollowUps(db, deps("Hi."), noon(0));
    assert.deepEqual([booked, lost, stopped, paused, skipped, sameDay].map((x) => mails.filter((y) => y.to === x.email).length), [1, 1, 1, 0, 0, 0]);
    assert.equal((await messages(sameDay))[0].state, "sent", "the email sent before the plans counts as that step");

    const meeting = ok<{ id: string }>(await db.from("meetings").insert({ org_id: booked.org, title: "Call", meeting_type: "discovery_call", scheduled_at: new Date(noon(3)).toISOString() }).select("id").single()).id;
    ok(await db.from("call_bookings").insert({ meeting_id: meeting, org_id: booked.org, lead_id: booked.lead.id, starts_at: new Date(noon(3)).toISOString(), ends_at: new Date(noon(3) + 1_800_000).toISOString(), blocked_until: new Date(noon(3) + 2_700_000).toISOString(), visitor_name: "Pat", visitor_email: booked.email, visitor_time_zone: "America/New_York", manage_token: "manage-token-zz70-padding-xx" }));
    await transitionStage(db, lost.deal, "lead", "lost", staff, { reason: "no" });
    ok(await db.from("email_stops").insert({ email: stopped.email, reason: "asked" }));
    await runFollowUps(db, deps("Hi."), noon(2));
    assert.deepEqual(await Promise.all([booked, lost, stopped].map(async (x) => (await enrollment(x, "new_lead"))!.status)), ["stopped", "stopped", "stopped"]);
    assert.equal((await enrollment(booked, "new_lead"))!.outcome, "booked");
    assert.equal((await enrollment(paused, "new_lead"))!.status, "paused");

    // To its end, and on into the drip once that is on.
    for (const d of [4, 6, 8]) await runFollowUps(db, deps("Hi."), noon(d));
    assert.equal((await enrollment(skipped, "new_lead"))!.status, "finished");
    assert.equal(mails.filter((x) => x.to === skipped.email).length, 2, "days 3 and 7, not the one James skipped");
    assert.equal(await enrollment(skipped, "drip"), null);
    await changePlan(db, drip.id, { on: true });
    await runFollowUps(db, deps("Hi."), noon(9));
    assert.equal((await enrollment(skipped, "drip"))!.status, "active");
    for (const id of [first.id, drip.id]) await changePlan(db, id, { on: false, send_mode: "ask" });
  });

  await t.test("calls: James's phone first, then theirs; recorded, written down and noted", async () => {
    const p = await person();
    await assert.rejects(startCall(db, p.org, staff, phone), /until Twilio is connected/);
    ok(await db.from("integration_connections").insert({ kind: "twilio", name: "Twilio", username: `AC${"a".repeat(32)}`, header_name: `MG${"b".repeat(32)}`, secret_ciphertext: seal("connection", "c".repeat(32)), secret_last4: "cccc" }));
    await assert.rejects(startCall(db, p.org, staff, phone), /until your phone number/);
    ok(await db.from("call_settings").update({ my_phone: "+13055550100", twilio_number: "+13055550199", record_on: true, notice_on: true }).eq("id", 1));
    const call = await startCall(db, p.org, staff, phone);
    assert.equal(twilio[0].form.get("To"), "+13055550100", "James's phone rings first");
    assert.equal(twilio[0].form.get("From"), "+13055550199");
    await assert.rejects(startCall(db, p.org, staff, phone), /already being connected/);
    assert.match(await callStep(db, call.id, "owner", {}), /Press any key to call ZZ Flow/);
    const connect = await callStep(db, call.id, "connect", { Digits: "1" });
    assert.match(connect, new RegExp(`\\+1${p.lead.phone_key}`));
    assert.match(connect, /record-from-answer-dual/);
    assert.match(await callStep(db, call.id, "answered", {}), /may be recorded/);
    for (const [track, seq, words] of [["inbound_track", 1, "Hi, it's James."], ["outbound_track", 2, "Hello James, we need scheduling fixed."], ["outbound_track", 2, "Hello James, we need scheduling fixed."]] as const)
      await callStep(db, call.id, "words", { TranscriptionEvent: "transcription-content", Track: track, SequenceId: String(seq), Timestamp: new Date(Date.now() + seq * 1000).toISOString(), TranscriptionData: JSON.stringify({ transcript: words }) });
    await callStep(db, call.id, "recorded", { RecordingStatus: "completed", RecordingSid: `RE${"d".repeat(32)}`, RecordingDuration: "95" });
    await callStep(db, call.id, "dialed", { DialCallStatus: "completed", DialCallDuration: "95" });
    await callStep(db, call.id, "status", { CallStatus: "completed" });
    let c = (await getCall(db, call.id))!;
    assert.deepEqual([c.status, c.seconds, c.recording_seconds, c.direction], ["completed", 95, 95, "out"]);
    await finishCalls(db, deps("What was said: they need scheduling fixed."), Date.now() + 2 * 60_000);
    c = (await getCall(db, call.id))!;
    assert.match(c.transcript!, /^James: Hi, it's James\.\nThem: Hello James, we need scheduling fixed\.$/);
    assert.deepEqual([c.words_status, c.breakdown_status, c.breakdown], ["done", "done", "What was said: they need scheduling fixed."]);
    assert.ok((await listItems(db, p.org)).rows.some((r) => r.kind === "call" && r.call_id === call.id));

    // Nobody presses a key: no call to the lead.
    const q = await person();
    const missed = await startCall(db, q.org, staff, phone);
    await callStep(db, missed.id, "owner", {});
    await callStep(db, missed.id, "status", { CallStatus: "completed" });
    assert.deepEqual([(await getCall(db, missed.id))!.status, (await getCall(db, missed.id))!.words_status], ["cancelled", "off"]);

    // Somebody phones in: known first, then a stranger.
    const known = await incomingCall(db, { CallSid: "CAknown", From: `+1${p.lead.phone_key}` });
    assert.match(known.twiml, /may be recorded[\s\S]*<Dial[\s\S]*\+13055550100/);
    await nameCaller(db, known.callId!);
    assert.equal((await getCall(db, known.callId!))!.org_id, p.org);
    assert.equal((await incomingCall(db, { CallSid: "CAknown", From: `+1${p.lead.phone_key}` })).callId, known.callId, "Twilio asking twice is one call");
    assert.match(await callStep(db, known.callId!, "dialed", { DialCallStatus: "no-answer" }), /can&#39;t come to the phone/);
    const stranger = await incomingCall(db, { CallSid: "CAstranger", From: "+13055559876" });
    await nameCaller(db, stranger.callId!);
    const org = (await getCall(db, stranger.callId!))!.org_id!;
    const b = (await getBusiness(db, org))!;
    assert.deepEqual([b.name, b.place], ["Caller (305) 555-9876", "review"]);
    assert.ok(mails.some((x) => x.to === "owner@example.com"), "James is told");

    // No words from Twilio, and no model: both say so and the recording stays.
    const silent = await incomingCall(db, { CallSid: "CAsilent", From: `+1${p.lead.phone_key}` });
    await callStep(db, silent.callId!, "taken", {});
    await callStep(db, silent.callId!, "recorded", { RecordingStatus: "completed", RecordingSid: `RE${"e".repeat(32)}`, RecordingDuration: "9" });
    await callStep(db, silent.callId!, "dialed", { DialCallStatus: "completed", DialCallDuration: "9" });
    await finishCalls(db, deps(null), Date.now() + 10 * 60_000);
    const s = (await getCall(db, silent.callId!))!;
    assert.deepEqual([s.words_status, s.recording_sid], ["failed", `RE${"e".repeat(32)}`]);
    assert.match(s.words_problem!, /sent no words/);
  });

  await t.test("one thread: who waits for an answer, notes stay ours, taking over holds everywhere", async () => {
    const p = await person();
    const before = await countThreads(db);
    const c = await startConversation(db, "text", { lead_id: p.lead.id, org_id: p.org, verified: true, can_book: true, source: "test" });
    await addMessage(db, c, "assistant", "Hi Pat.", { status: "sent" });
    await addMessage(db, c, "lead", "Can you call me?");
    const t1 = readKey(p.org)!;
    await take(db, t1, staff);
    assert.equal((await countThreads(db)).needs, before.needs + 1);
    await addNote(db, t1, staff, "Sounds busy.");
    assert.equal((await countThreads(db)).needs, before.needs + 1, "a note to ourselves is no answer");
    assert.deepEqual((await listItems(db, p.org)).rows.map((r) => [r.kind, r.sender]), [["text", "assistant"], ["text", "lead"], ["note", "note"]]);
    await markAnswered(db, t1, staff);
    assert.equal((await countThreads(db)).needs, before.needs);
    const mail = await startConversation(db, "email", { lead_id: p.lead.id, org_id: p.org, verified: true, can_book: true, source: "test" });
    assert.ok(mail.taken_over_at, "a new way of talking starts taken over too");
    await giveBack(db, t1);
    assert.equal((await getThreadRow(db, p.org))!.org_id, p.org);
    assert.equal(readKey("nonsense"), null);
  });

  await t.test("billing and Today count what is there", async () => {
    const rows = (await listBilling(db, { page: 1 }, true)).rows;
    assert.ok(rows.length >= 1);
    assert.equal(rows[0].kind, "one_time", "a single payment is one-time");
    assert.equal(rows[0].state, "paid");
    const today = await getTodayNumbers(db, new Date(Date.now() - 30 * DAY).toISOString());
    assert.equal(today.open, Object.values(today.steps).reduce((a, b) => a + b, 0));
    assert.equal(today.clients, 1);
  });

  const need = async (p: Made) => (await listNeeds(db, 1)).rows.filter((r) => r.href!.includes(p.org));
  const calls = async (p: Made) => ok<{ id: string; outcome: string; own_phone: boolean; handed_over: boolean; call_back_at: string | null }[]>(await db.from("calls").select("*").eq("org_id", p.org).order("started_at"));
  const tell = (p: Made, body: Record<string, unknown>, now?: Date) => recordOutcome(db, p.org, staff, body, now);

  await t.test("call script: from the record, and the assistant's two lines are written once and checked", async () => {
    const p = await person({ utm_source: "facebook", utm_term: "120254731023610666", time_zone: "America/Chicago" });
    const plain = await getScript(db, p.org, deps(null));
    assert.equal(plain.written, false);
    assert.equal(plain.facts.ad, "Jobs getting lost");
    assert.equal(plain.facts.times.length, 2);
    const open = await getOpenSlots(db, await getAutomationSettings(db));
    for (const at of plain.facts.times) assert.ok(open.includes(at), "a time offered is really open");
    assert.match(plain.script.steps[0].lines[0].say, /You sent us your details/);
    const asked = seen.length;
    const good = JSON.stringify({ reason: "You clicked on jobs getting lost.", question: "Which one slipped last?" });
    const written = await getScript(db, p.org, deps(good));
    assert.equal(written.script.steps[2].lines[0].say, "Which one slipped last?");
    assert.equal((await getScript(db, p.org, deps(good))).written, true);
    assert.equal(seen.length, asked + 1, "written once, then kept");
    for (const [i, bad] of [{ reason: "It costs $500.", question: "Fine?" }, { reason: "We did this for RBL Safety.", question: "Fine?" }, { reason: "You lose 40 percent.", question: "Fine?" }, { reason: "No question here.", question: "Tell me." }].entries()) {
      const q = await person({ utm_source: "facebook", utm_term: "120254731023610666" });
      const got = (await getFacts(db, q.org))!;
      assert.equal(await getLines(db, deps(JSON.stringify(bad)), q.org, got.facts, [`Answer ${i}`], null), null, JSON.stringify(bad));
    }
    await saveWords(db, { frame: "ZZ changed." }, staff);
    assert.equal((await getScript(db, p.org, deps(null))).script.steps[1].lines[0].say, "ZZ changed.");
    await saveWords(db, {}, staff);
    await saveSheet(db, p.org, { hurts: "jobs slip", number: "10 hours", wants: "sleep", deciders: "Sam" }, staff);
    assert.ok((await listEvents(db, p.org, true, 1)).rows.some((e) => /jobs slip/.test(JSON.stringify(e))), "in What has happened too");
  });

  await t.test("after the call: booked sends the invite and moves them to step 3", async () => {
    const p = await person();
    assert.ok((await need(p)).length, "a new lead waits for a call");
    const [at] = await getOpenSlots(db, await getAutomationSettings(db));
    await assert.rejects(tell(p, { outcome: "booked" }), /Pick the time/);
    const done = await tell(p, { outcome: "booked", at });
    assert.ok(done.emails.length >= 1);
    assert.equal(await step(p), 3);
    assert.deepEqual((await calls(p)).map((c) => [c.outcome, c.own_phone]), [["booked", true]]);
    assert.equal((await need(p)).some((n) => n.id.startsWith("lead:")), false);
    await assert.rejects(tell(p, { outcome: "booked", at: (await getOpenSlots(db, await getAutomationSettings(db)))[3] }), /already have a call booked/);
  });

  await t.test("after the call: a call back is on the Dashboard when its time comes, and not before", async () => {
    const p = await person();
    await assert.rejects(tell(p, { outcome: "call_back", at: new Date(Date.now() - 1000).toISOString() }), /still to come/);
    await tell(p, { outcome: "call_back", at: new Date(Date.now() + DAY).toISOString() });
    assert.equal((await need(p)).length, 0);
    ok(await db.from("calls").update({ call_back_at: new Date(Date.now() - 60_000).toISOString() }).eq("org_id", p.org));
    assert.deepEqual((await need(p)).map((n) => [n.rank, n.line]), [[1, `Call ZZ Flow ${n} back.`]]);
  });

  await t.test("after the call: no answer counts, and the third day hands them to the follow-up plan", async () => {
    const p = await person();
    for (const days of [2, 1]) await tell(p, { outcome: "no_answer" }, new Date(Date.now() - days * DAY));
    assert.deepEqual(await getTries(db, p.org), { tries: 2, days: 2 });
    ok(await db.from("followup_plans").update({ on_at: null }).eq("key", "new_lead"));
    assert.match((await tell(p, { outcome: "no_answer" })).message, /try 3.*can't take over.*paused/);
    const q = await person();
    ok(await db.from("followup_plans").update({ on_at: new Date().toISOString() }).eq("key", "new_lead"));
    for (const days of [2, 1, 0]) await tell(q, { outcome: "no_answer" }, new Date(Date.now() - days * DAY));
    assert.equal((await enrollment(q, "new_lead"))!.status, "active");
    assert.deepEqual((await calls(q)).map((c) => c.handed_over), [false, false, true]);
    assert.equal((await need(q)).some((n) => n.id.startsWith("lead:")), false);
    const r = await person({ consent_at: null });
    for (const days of [2, 1]) await tell(r, { outcome: "no_answer" }, new Date(Date.now() - days * DAY));
    assert.match((await tell(r, { outcome: "no_answer" })).message, /never ticked the agreement/);
  });

  await t.test("after the call: not a fit needs a reason, and stops everything", async () => {
    const p = await person();
    await assert.rejects(tell(p, { outcome: "not_a_fit", reason: " " }), /few words/);
    await tell(p, { outcome: "not_a_fit", reason: "Too small" });
    assert.equal((await getBusiness(db, p.org))!.place, "not_a_fit");
    assert.equal((await calls(p))[0].outcome, "not_a_fit");
    await assert.rejects(tell(p, { outcome: "no_answer" }), /open lead/);
    await assert.rejects(tell(p, { outcome: "sold" }), /open lead/);
  });

  await t.test("a call through Twilio: its outcome goes on that call, and its breakdown fills the fields to confirm", async () => {
    const p = await person();
    const call = await startCall(db, p.org, staff, phone);
    await tell(p, { outcome: "call_back", at: new Date(Date.now() + DAY).toISOString() });
    assert.equal((await calls(p)).length, 1, "no second row for the same call");
    ok(await db.from("calls").update({ status: "completed", ended_at: new Date().toISOString(), words_status: "done", transcript: "Them: We lose jobs.", breakdown_status: "waiting" }).eq("id", call.id));
    await finishCalls(db, deps(JSON.stringify({ hurts: "We lose jobs", number: "", wants: "", deciders: "" })));
    const { heard, sheet } = await getScript(db, p.org, deps(null));
    assert.equal(heard!.hurts, "We lose jobs");
    assert.equal(sheet.hurts, "", "nothing is saved until a person says so");
    await saveSheet(db, p.org, { ...sheet, hurts: heard!.hurts }, staff);
    assert.equal((await getScript(db, p.org, deps(null))).heard, null);
  });

  // ---------- Stage 74: the form, one question at a time ----------
  const OWNER = { role: "owner", teamSize: "6-20", businessType: "construction", businessTypeOther: null, website: null } as const;
  let f = 0;
  const typed = (over: Partial<StartForm> = {}): StartForm => {
    const i = ++f;
    return { token: `zz74-form-token-${i}-padding-padding`, fullName: `Sam Stage${i}`, companyName: `ZZ Stage 74 Test ${i}`, email: `zz74-${i}@example.com`, phone: "", hurts: "Jobs are getting lost", answers: { ...OWNER }, visitId: null, page: "/", timeZone: "America/Chicago", ...over };
  };
  const starts = async (token: string) => ok<{ org_id: string; lead_id: string | null; finished_at: string | null; email: string | null; phone: string | null }[]>(await db.from("form_starts").select("*").eq("token", token));
  const orgsNamed = async (name: string) => ok<{ id: string }[]>(await db.from("organizations").select("id").ilike("name", `${name}%`)).length;
  const consent = readConsent({ agreed: true, page: "/" });
  const send = (s: StartForm, over: Partial<StartForm> = {}) => {
    const x = { ...s, ...over };
    return takeLead(db, { fullName: x.fullName, companyName: x.companyName, email: x.email, phone: x.phone, biggestProblem: x.hurts, revenueRange: "", employeeCount: null, whatTheyWantBuilt: "", timeline: "", answers: x.answers, startToken: x.token }, { origin: "contact_form", siteOrigin: "http://test", visitId: x.visitId, page: "/", consent, timeZone: x.timeZone });
  };

  await t.test("quit halfway: one record, its own place, and nobody is ever contacted by itself", async () => {
    const before = await getTodayNumbers(db, new Date(0).toISOString());
    const mailsBefore = mails.length;
    const s = typed({ phone: "" });
    await saveStart(db, { ...s, email: "zz74-typo@example.co" });
    await saveStart(db, s);
    await saveStart(db, { ...s, phone: "(305) 555-7401" });
    const [row] = await starts(s.token);
    assert.equal(await orgsNamed(s.companyName), 1, "typing on never makes a second one");
    const b = (await getBusiness(db, row.org_id))!;
    assert.deepEqual([b.place, b.lead_id, b.email, b.phone, b.hurts, b.consent_at], ["started", null, s.email, "(305) 555-7401", "Jobs are getting lost", null]);
    const after = await getTodayNumbers(db, new Date(0).toISOString());
    assert.deepEqual([after.started, after.open], [before.started + 1, before.open], "counted by itself, not among the open leads");
    assert.ok((await listBusinesses(db, { place: "started" })).rows.some((r) => r.org_id === row.org_id));
    assert.ok(!(await listBusinesses(db, { q: s.companyName })).rows.length, "not in the open list");
    assert.ok(!(await listNeeds(db, 1)).rows.some((r) => r.href?.includes(row.org_id)), "and never pressed on the owner as a lead to call");

    ok(await db.from("followup_plans").update({ on_at: new Date(Date.now() - 30 * DAY).toISOString() }).neq("key", "zz"));
    for (const day of [0, 1, 3, 7]) await runFollowUps(db, deps("Hello there."), noon(day));
    ok(await db.from("followup_plans").update({ on_at: null }).neq("key", "zz"));
    for (const table of ["leads", "automated_emails", "communication_log", "assistant_conversations", "calls"]) assert.equal(ok<unknown[]>(await db.from(table).select("id").eq("org_id", row.org_id)).length, 0, table);
    assert.ok(!mails.slice(mailsBefore).some((m) => m.to.includes("zz74")));
    await getFollowUps(db);

    const { facts, script } = await getScript(db, row.org_id, deps(null));
    assert.deepEqual([facts.hurts, facts.started, facts.zone], ["Jobs are getting lost", true, "America/Chicago"]);
    assert.ok(!/You sent us/.test(JSON.stringify(script)), "nobody says they sent something they didn't");
    assert.match((await tell({ org: row.org_id } as Made, { outcome: "call_back", at: new Date(Date.now() + 1000).toISOString() })).message, /Saved/);
    assert.ok((await listEvents(db, row.org_id, true, 1)).rows.some((e) => /did not finish/.test(e.title ?? "")));
  });

  await t.test("finished later: a normal lead on the same record, from this browser or another", async () => {
    for (const same of [true, false]) {
      const s = typed({ hurts: "Invoices go out late" });
      await saveStart(db, s);
      const [row] = await starts(s.token);
      ok(await db.from("organizations").update({ notes: "ZZ typed by staff" }).eq("id", row.org_id));
      const done = await send(s, { phone: same ? "(305) 555-7402" : "(305) 555-7405", ...(same ? { companyName: `${s.companyName} LLC` } : { token: `${s.token}-other` }) });
      assert.equal(done.lead!.org_id, row.org_id);
      assert.equal(await orgsNamed(s.companyName), 1);
      const b = (await getBusiness(db, row.org_id))!;
      assert.deepEqual([b.place, b.lead_id, b.hurts, b.name], ["open", done.lead!.id, "Invoices go out late", same ? `${s.companyName} LLC` : s.companyName]);
      assert.ok(b.consent_at);
      const org = ok<{ notes: string }>(await db.from("organizations").select("notes").eq("id", row.org_id).single());
      assert.equal(org.notes, "ZZ typed by staff", "what staff wrote stays");
      const records = ok<{ name: string }[]>(await db.from("opportunities").select("name").eq("org_id", row.org_id));
      assert.equal(records.length, 1);
      assert.ok(!/did not finish/.test(records[0].name));
      assert.ok((await starts(s.token))[0].finished_at);
      await saveStart(db, { ...s, companyName: "ZZ late save" });
      assert.equal(await orgsNamed("ZZ late save"), 0, "a save that arrives late changes nothing");
      assert.equal(done.qualified, true);
    }
  });

  await t.test("someone we already have: noted on their page, never a second one", async () => {
    const p = await person();
    const s = typed();
    await saveStart(db, { ...s, email: "", phone: "(305) 555-7499" });
    const [first] = await starts(s.token);
    await saveStart(db, { ...s, email: p.email, phone: "(305) 555-7499" });
    const [now] = await starts(s.token);
    assert.equal(now.org_id, p.org);
    assert.equal(ok<unknown[]>(await db.from("organizations").select("id").eq("id", first.org_id)).length, 0, "the one made a moment before is taken back");
    assert.equal((await getBusiness(db, p.org))!.place, "open");
    const done = await send(s, { email: p.email });
    assert.ok(done.submission, "kept with the lead that is there");
    assert.ok((await starts(s.token))[0].finished_at);
    await finishStart(db, s.token, done.lead);
  });

  await t.test("not an owner or manager: finishes, and the rules from before apply", async () => {
    for (const role of ["employee", "none"] as const) {
      const s = typed({ answers: role === "none" ? { role, teamSize: null, businessType: null, businessTypeOther: null, website: null } : { ...OWNER, role } });
      const was = mails.length;
      await saveStart(db, s);
      const done = await send(s, { phone: "(305) 555-7403" });
      assert.deepEqual([done.qualified, done.canBook, done.emailId], [false, false, null]);
      assert.equal((await getBusiness(db, done.lead!.org_id))!.place, "not_a_fit");
      assert.equal(mails.length, was, "no email of any kind");
    }
    assert.equal(readConsent({ agreed: false, page: "/" }), null, AGREEMENT_MISSED);
  });

  await t.test("the form's steps are counted on the person, before and after they are a lead", async () => {
    const visit = crypto.randomUUID();
    ok(await db.from("funnel_people").insert({ person_id: visit, utm_campaign: "zz74", utm_content: "zz74-ad" }));
    for (const q of [1, 2, 3, 7]) ok(await db.from("funnel_events").insert({ person_id: visit, step: "form_step", question_number: q }));
    const s = typed({ visitId: visit });
    const { lead } = await send(s, { phone: "(305) 555-7404" });
    const { person_id } = ok<{ person_id: string }>(await db.from("leads").select("person_id").eq("id", lead!.id).single());
    ok(await db.from("funnel_events").insert([{ person_id, lead_id: lead!.id, step: "form_step", question_number: 8 }, { person_id, lead_id: lead!.id, step: "next_assessment", question_number: 0 }]));
    await reconcileFunnel(db);
    const day = (d: number) => new Date(Date.now() + d * DAY).toISOString().slice(0, 10);
    const report = await getReport(db, { from: day(-2), to: day(1) }, "America/New_York");
    const mine = report.people.filter((x) => x.utmContent === "zz74-ad");
    assert.deepEqual(formCounts(mine), { reached: [1, 1, 1, 1, 1, 1, 1], finished: 1, assessment: 1, booking: 0 });
    assert.deepEqual(mine[0].answers, [], "never taken for answers in the assessment");
  });

  await t.test("lists, and an AI that builds them", (inner) => listFlows(inner, db, mails));
  await t.test("prospects with a phone number, an email, or both, and calling them", (inner) => callFlows(inner, db, mails, staff, phone));
});
