// Stage 64: importing prospects, who is left out, what an email says, when one goes out, and what ends it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { isStillWaiting, type Lead } from "../automation/leads";
import { enroll, launchProblems, OutreachError, saveSteps, sendTest, setCampaign, takeOut } from "./campaigns";
import { cleanMapping, matchColumns, parseCsv, rowToProspect } from "./csv";
import { importProspects } from "./importer";
import { signature } from "../integrations/signing";
import { eventOf, NOT_SET_UP, outreachProvider, readResendEvents, type OutreachMail, type OutreachProvider } from "./provider";
import { NO_MATCH, REMOVED_LABELS, countReasons, dailyLimit, fillIn, isEmailAddress, isRoleAddress, isTestAddress, minutesLeft, nextGap, outreachFooter, pauseReason, sortProspects, stepProblem, stepsProblem, toProspect, type Match, type RemovedReason } from "./rules";
import { formatPhone, readPhone } from "@/shared/phone";
import { checkReports } from "./reports";
import { buildEmail, runOutreach } from "./send";
import { parseOutreachSettings } from "./settings";
import { handleEvents, markReplied, optIn, prospectTokens, readRef, touchOf, unsubscribe } from "./state";
import type { Prospect } from "./types";

delete process.env.RESEND_API_KEY;
// No test may reach the internet.
globalThis.fetch = () => Promise.reject(new Error("no network in tests"));

const HEAD = "First Name,Last Name,Title,Company Name,Email,Work Direct Phone,Industry,# Employees,City,State,Website,Person Linkedin Url";

test("import: an Apollo export matches by itself", () => {
  const [headers, ...rows] = parseCsv(`\uFEFF${HEAD}\r\nPat,Example,Owner,"Acme, Inc.",Pat@Acme.com,'937-555-0100,construction,"1,200",Dayton,Ohio,http://acme.com,http://linkedin.com/in/pat\r\n\r\n`);
  assert.equal(rows.length, 1);
  assert.deepEqual(toProspect(rowToProspect(rows[0], matchColumns(headers))), { email: "pat@acme.com", first_name: "Pat", last_name: "Example", title: "Owner", company: "Acme, Inc.", phone: "+19375550100", bad_phone: null, industry: "construction", employee_count: 1200, city: "Dayton", state: "Ohio", website: "http://acme.com", linkedin: "http://linkedin.com/in/pat", facebook: null, team_size: null, found_at: null, why_fit: null, extra: {} });
});

test("import: other files are mapped by hand, and odd ones still read", () => {
  assert.deepEqual(matchColumns(["Wer", "Adresse"]), {});
  assert.deepEqual(cleanMapping({ email: 1, full_name: 0, city: 9, state: "0", nonsense: 1 }, 2), { email: 1, full_name: 0 });
  const [, row] = parseCsv('Wer;Adresse\n"Pat ""PJ"" Example\nJr";pat@acme.com');
  const p = toProspect(rowToProspect(row, { email: 1, full_name: 0 }));
  assert.equal(p.first_name, "Pat");
  assert.equal(p.last_name, '"PJ" Example Jr');
  assert.equal(toProspect({ employee_count: "11-50" }).employee_count, null, "a range is not a count");
});

test("addresses: format and shared addresses", () => {
  for (const ok of ["pat@acme.com", "pat.o'brien+x@mail.acme.co.uk"]) assert.ok(isEmailAddress(ok), ok);
  for (const bad of ["", "pat", "pat@acme", "pat@@acme.com", ".pat@acme.com", "pa..t@acme.com", "pat@-acme.com", "pat @acme.com", "pat@acme.c"]) assert.ok(!isEmailAddress(bad), bad);
  for (const role of ["info@a.com", "sales@a.com", "no-reply@a.com", "accounts.payable@a.com", "sales2@a.com"]) assert.ok(isRoleAddress(role), role);
  for (const person of ["pat@a.com", "salesha@a.com", "infante@a.com"]) assert.ok(!isRoleAddress(person), person);
  assert.ok(isTestAddress("a@example.com") && isTestAddress("a@mail.example.org") && !isTestAddress("a@notexample.com"));
});

/** Plays fn_outreach_match: what is known about each address or number. */
const matcher = (known: Record<string, { [K in keyof Match]?: Match[K] | (() => Match[K]) }>) => (name: string, a: Row) =>
  name === "fn_outreach_match" ? (a.p_asked as { email: string | null; phone: string | null }[]).map((x) => ({ ...NO_MATCH, ...Object.fromEntries(Object.entries(known[x.email ?? x.phone ?? ""] ?? {}).map(([k, v]) => [k, typeof v === "function" ? (v() ?? null) : v])) })) : 1;

test("phone numbers: the ways people write them, one clean form, and what can't be real", () => {
  for (const [given, want] of Object.entries({
    "(662) 555-0196": "+16625550196", "662.555.0196": "+16625550196", "1-662-555-0196": "+16625550196", "+1 (662) 555 0196": "+16625550196", "6625550196": "+16625550196", "6625550196.0": "+16625550196", "'662-555-0196": "+16625550196",
    "Cell: 662-555-0196": "+16625550196", "tel 662 555 0196": "+16625550196", "662-555-0196 (office)": "+16625550196", "662-555-0196 / 662-555-0197": "+16625550196", "1-800-FLOWERS": "+18003569377",
    "+44 (0)20 7946 0958": "+442079460958", "011 44 20 7946 0958": "+442079460958", "+49 30 901820": "+4930901820",
  })) assert.deepEqual([given, readPhone(given)?.phone], [given, want]);
  assert.deepEqual(readPhone("662-555-0196 ext. 12"), { phone: "+16625550196", extension: "12", problem: null });
  for (const [given, why] of Object.entries({ "555-0196": "phone_short", "662555019": "phone_short", "66255501961234": "phone_long", "000 000 0000": "phone_same", "+1 222-222-2222": "phone_same", "call me": "phone_words", "+1234": "phone_short" })) assert.deepEqual([given, readPhone(given)?.problem], [given, why]);
  assert.equal(readPhone("  "), null);
  assert.equal(formatPhone("+16625550196"), "(662) 555-0196");
  assert.equal(formatPhone("+442079460958"), "+442079460958");
});

test("a phone number, an email, or both; only neither is refused", () => {
  const rows = [{ phone: "662-555-0101" }, { email: "b@a.com" }, { email: "c@a.com", phone: "662-555-0102" }, { first_name: "Nobody" }, { phone: "555" }, { email: "d@a.com", phone: "1111111111" }, { email: "info@a.com", phone: "662-555-0103" }, { email: "nope" }].map((r) => toProspect(r));
  const s = sortProspects(rows, [], new Set());
  assert.deepEqual(s.kept.map((k) => [k.person.email, k.person.phone]), [["", "+16625550101"], ["b@a.com", null], ["c@a.com", "+16625550102"], ["d@a.com", null], ["", "+16625550103"]]);
  assert.deepEqual(countReasons(s.removed), { no_contact: 1, phone_short: 1, bad_format: 1 });
  assert.equal(REMOVED_LABELS.no_contact, "No phone number or email");
  assert.deepEqual(s.unused.map((u) => [u.given, u.why]), [["1111111111", "phone_same"], ["info@a.com", "role_address"]], "what wasn't real is told, and kept in their other details");
  assert.equal(s.kept[3].person.extra["Phone number not used"], "1111111111");
});

test("duplicates: by email first, then by phone; two different people are noted, never merged by themselves", () => {
  const at = (email: string, phone: string, first_name = "Pat") => toProspect({ email, phone, first_name });
  const m = (x: Partial<Match>): Match => ({ ...NO_MATCH, ...x });
  const one = (p: ReturnType<typeof at>, x: Partial<Match>) => sortProspects([p], [m(x)], new Set());
  assert.equal(one(at("a@a.com", ""), { email_id: "A" }).kept[0].id, "A");
  assert.equal(one(at("new@a.com", "662-555-0101", "Lee"), { phone_id: "B" }).kept[0].id, "B", "no email match: the number decides");
  const both = one(at("a@a.com", "662-555-0101"), { email_id: "A", phone_id: "B" }).kept[0];
  assert.deepEqual([both.id, both.clash], ["A", "B"]);
  assert.equal(one(at("a@a.com", "662-555-0101"), { email_id: "A", phone_id: "A" }).kept[0].clash, null);
  // The same person twice in one file, known by the number the second time: one record with both.
  const file = sortProspects([at("", "662-555-0101"), at("late@a.com", "(662) 555 0101"), at("", "662-555-0199")], [], new Set());
  assert.deepEqual([file.kept.length, file.kept[0].person.email, file.removed.map((r) => r.reason)], [2, "late@a.com", ["duplicate"]]);
  // Do not call.
  assert.deepEqual(one(at("", "662-555-0101"), { do_not_call: true }).removed.map((r) => r.reason), ["do_not_call"]);
  assert.equal(one(at("a@a.com", "662-555-0101"), { do_not_call: true }).kept.length, 1, "they can still be emailed");
  assert.deepEqual(one(at("", "662-555-0101"), { phone_why: "client" }).removed.map((r) => r.reason), ["client"]);
});

test("import: every reason someone is left out", () => {
  const known = new Map<string, Match["email_why"]>([["lead@a.com", "lead"], ["client@a.com", "client"], ["contact@acme.com", "contact"], ["stop@a.com", "stopped"], ["dq@a.com", "disqualified"]]);
  const rows = ["", "nope", "ok@a.com", "OK@a.com", "info@a.com", "x@nomail.com", ...known.keys()].map((email) => toProspect({ email }));
  const { kept, removed } = sortProspects(rows, rows.map((r) => ({ ...NO_MATCH, email_why: known.get(r.email) ?? null })), new Set(["nomail.com"]));
  assert.deepEqual(kept.map((k) => k.person.email), ["ok@a.com"]);
  assert.deepEqual(countReasons(removed), { no_contact: 1, bad_format: 1, duplicate: 1, role_address: 1, no_mail_server: 1, lead: 1, client: 1, contact: 1, stopped: 1, disqualified: 1 });
});

test("import: saves who stays, asks DNS only about them, and keeps a domain that didn't answer", async () => {
  const asked: string[] = [];
  const { db, tables } = testDb({}, matcher({ "lead@known.com": { email_why: "lead" } }));
  const s = await importProspects(db, ["pat@acme.com", "lead@known.com", "x@none.com", "y@slow.com"].map((email) => toProspect({ email })), { source: "csv", listName: " My  list ", tags: ["vip"] }, async (d) => {
    asked.push(d);
    return d === "none.com" ? "no" : d === "slow.com" ? "unknown" : "yes";
  });
  assert.deepEqual([s.total, s.kept, s.unchecked, s.removed], [4, 2, 1, { lead: 1, no_mail_server: 1 }]);
  assert.deepEqual(asked.sort(), ["acme.com", "none.com", "slow.com"]);
  assert.deepEqual(tables.outreach_prospects.map((p) => [p.email, p.tags]), [["pat@acme.com", ["vip"]], ["y@slow.com", ["vip"]]]);
  assert.equal(tables.outreach_lists[0].name, "My list");
  assert.equal(tables.outreach_events.length, 2);
  assert.equal(new Set(tables.outreach_prospects.flatMap((p) => [p.link_token, p.stop_token])).size, 4, "every link is its own");
});

test("import: someone we have already joins the list without a second record, and the list says who built it", async () => {
  const filled: Row[] = [];
  const { db, tables } = testDb({ outreach_prospects: [{ id: "old", email: "old@acme.com", first_name: "Pat" }], profiles: [{ id: "u", full_name: "James Vance" }] }, (name, a) => (name === "fn_outreach_match" ? matcher({ "old@acme.com": { email_id: "old" }, "gone@acme.com": { email_why: "stopped" }, "new@acme.com": { email_id: () => tables.outreach_prospects.find((p) => p.email === "new@acme.com")?.id as string } })(name, a) : (filled.push(...((a.p_people as Row[]) ?? [])), 1)));
  const people = ["old@acme.com", "new@acme.com", "gone@acme.com"].map((email) => toProspect({ email }));
  const s = await importProspects(db, people, { source: "apollo", listName: "A", by: "u" }, async () => "yes");
  assert.deepEqual([s.kept, s.known, s.removed], [1, 1, { stopped: 1 }]);
  assert.equal(tables.outreach_prospects.length, 2);
  assert.deepEqual(tables.outreach_list_members.map((m) => [m.prospect_id === "old", m.was_known]).sort(), [[false, false], [true, true]]);
  assert.deepEqual(filled.map((f) => f.email), ["old@acme.com"]);
  assert.deepEqual([tables.outreach_lists[0].built_by, tables.outreach_lists[0].built_by_name], ["apollo", "James"]);
  await importProspects(db, people, { source: "csv", listName: "B" }, async () => "yes");
  assert.equal(tables.outreach_lists.length, 2, "the same person on two lists, still stored once");
  assert.equal(tables.outreach_prospects.length, 2);
});

test("merge fields: filled in, with safe words when something is missing or isn't a name", () => {
  const text = "Hi {{first_name}}, about {{ company }}: {{link}}";
  assert.equal(fillIn(text, { first_name: "Pat", company: "Acme" }, "L"), "Hi Pat, about Acme: L");
  assert.equal(fillIn(text, { first_name: null, company: null }, "L"), "Hi there, about your company: L");
  assert.equal(fillIn(text, { first_name: "http://x.co", company: "Buy at www.x.co" }, "L"), "Hi there, about your company: L");
  assert.equal(fillIn("{{first_name}}", { first_name: "{{link}}", company: null }, "L"), "there", "a name can't smuggle a field in");
});

test("an email needs one link, an honest subject and known fields", () => {
  const good = { subject: "Leads", body: "Hi {{first_name}} {{link}}", day_offset: 0 };
  assert.equal(stepProblem(good), null);
  for (const bad of [{ subject: "" }, { subject: "Re: our call" }, { subject: "{{link}}" }, { body: "" }, { body: "no link" }, { body: "{{link}} {{link}}" }, { body: "{{link}} https://x.com" }, { body: "{{link}} {{city}}" }, { day_offset: 1.5 }, { day_offset: NaN }]) assert.ok(stepProblem({ ...good, ...bad }), JSON.stringify(bad));
  assert.equal(stepsProblem([{ number: 2, day_offset: 3 }, { number: 1, day_offset: 0 }]), null);
  assert.ok(stepsProblem([{ number: 1, day_offset: 1 }]));
  assert.ok(stepsProblem([{ number: 1, day_offset: 0 }, { number: 2, day_offset: 0 }]));
});

test("the four drafts in the migration pass the same checks and keep the line, the address and no prices", async () => {
  const { readFile } = await import("node:fs/promises");
  const sql = await readFile("supabase/migrations/0074_outreach_integrations_stage64.sql", "utf8");
  for (const slug of ["leads-dried-up", "whiteboard-dispatch", "jobs-getting-lost", "late-invoices"]) assert.ok(sql.includes(`'${slug}'`), slug);
  assert.equal(sql.split("We build it. We fix it. You run it.").length - 1, 12);
  assert.ok(outreachFooter("S").includes("VERUS Operating Partners LLC, PO Box 237, Cambridge City, IN 47327"));
});

test("ramp: 10 a day, 5 more each week, 30 at most", () => {
  const s = { daily_start: 10, weekly_step: 5, daily_max: 30 };
  const on = (day: string) => dailyLimit(s, "2027-01-04", day);
  assert.equal(dailyLimit(s, null, "2027-01-04"), 10);
  assert.deepEqual(["2027-01-04", "2027-01-10", "2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01", "2027-06-01"].map(on), [10, 10, 15, 20, 25, 30, 30]);
  assert.ok(parseOutreachSettings({ daily_start: "10", weekly_step: "5", daily_max: "30", bounce_pause_percent: "5", complaint_pause_percent: "0.1" }).ok);
  for (const bad of [{ daily_start: "0" }, { daily_max: "5" }, { weekly_step: "1.5" }, { bounce_pause_percent: "0" }, { complaint_pause_percent: "" }]) assert.ok(!parseOutreachSettings({ daily_start: "10", weekly_step: "5", daily_max: "30", bounce_pause_percent: "5", complaint_pause_percent: "0.1", ...bad }).ok, JSON.stringify(bad));
});

test("send window: weekdays 9 to 4 Eastern, winter and summer, no holidays, uneven gaps", () => {
  const left = (iso: string) => minutesLeft(new Date(iso));
  assert.equal(left("2027-01-05T13:59:00Z"), 0);
  assert.equal(left("2027-01-05T14:00:00Z"), 420);
  assert.equal(left("2027-01-05T20:59:00Z"), 1);
  assert.equal(left("2027-01-05T21:00:00Z"), 0);
  assert.equal(left("2027-07-06T13:00:00Z"), 420, "9:00 AM in summer time");
  assert.equal(left("2027-01-09T15:00:00Z"), 0, "Saturday");
  assert.equal(left("2027-01-01T15:00:00Z"), 0, "New Year's Day");
  assert.equal(left("2027-07-05T15:00:00Z"), 0, "July 4 is a Sunday: the Monday is off");
  assert.notEqual(nextGap(420, 10, 0.1), nextGap(420, 10, 0.9));
  assert.ok(nextGap(1, 30, 0) >= 2);
});

test("pause rule: over 5% bounced or 0.1% spam in the last 200, not at the limit", () => {
  const limits = { bounce_pause_percent: 5, complaint_pause_percent: 0.1 };
  const sends = (n: number, bounced: number, complained = 0) => Array.from({ length: n }, (_, i) => ({ bounced: i < bounced, complained: i < complained }));
  assert.equal(pauseReason([], limits), null);
  assert.equal(pauseReason(sends(200, 10), limits), null);
  assert.match(pauseReason(sends(200, 11), limits)!, /11 of the last 200 emails bounced \(5\.5%\)/);
  assert.match(pauseReason(sends(200, 0, 1), limits)!, /spam/);
  assert.equal(pauseReason([...sends(200, 0), ...sends(50, 50)], limits), null, "older ones don't count");
});

// ---------- against the stand-in database ----------

const SETTINGS = { id: 1, daily_start: 10, weekly_step: 5, daily_max: 30, bounce_pause_percent: "5", complaint_pause_percent: "0.1", first_sent_on: null, next_send_at: null, last_run_at: null, last_run_note: null };
const steps = (campaign: string): Row[] => [0, 3, 7].map((day, i) => ({ id: `${campaign}-s${i + 1}`, campaign_id: campaign, number: i + 1, day_offset: day, subject: `Subject ${i + 1}`, body: "Hi {{first_name}}, {{link}}" }));
const person = (id: string, email = `${id}@acme.com`): Row => ({ id, email, first_name: "Pat", last_name: "Example", company: "Acme", phone: null, tags: [], lead_id: null, replied_at: null, opted_in_at: null, unsubscribed_at: null, bounced_at: null, complained_at: null, ...prospectTokens() });

/** What fn_outreach_enroll does: anyone in a campaign already is passed over. */
let inCampaign: Row[] = [];
function enrollIn(_people: Row[], a: Row): number {
  const fresh = (a.p_prospects as string[]).filter((id) => !inCampaign.some((e) => e.prospect_id === id));
  inCampaign.push(...fresh.map((id) => ({ id: `n-${id}`, campaign_id: a.p_campaign, prospect_id: id, list_id: a.p_list, status: "active", next_step: 1, next_at: "2026-01-01T00:00:00.000Z", first_sent_at: null, created_at: "2026-01-01T00:00:00.000Z" })));
  return fresh.length;
}

function world(o: { status?: string; people?: Row[]; known?: Record<string, RemovedReason> } = {}) {
  const people = o.people ?? [person("p1")];
  return testDb(
    {
      outreach_settings: [{ ...SETTINGS }],
      outreach_campaigns: [{ id: "c1", name: "One", slug: "one", status: o.status ?? "running" }, { id: "c2", name: "Two", slug: "two", status: "draft" }],
      outreach_steps: [...steps("c1"), ...steps("c2")],
      outreach_prospects: people,
      outreach_enrollments: people.map((p, i) => ({ id: `e${i + 1}`, campaign_id: "c1", prospect_id: p.id, status: "active", next_step: 1, next_at: "2026-01-01T00:00:00.000Z", first_sent_at: null, created_at: "2026-01-01T00:00:00.000Z" })),
      outreach_messages: [], outreach_events: [], email_stops: [], profiles: [{ id: "o", role: "verus_admin", email: "owner@example.com", created_at: "2026-01-01" }],
    },
    (name, a) => (name === "fn_outreach_enroll" ? enrollIn(people, a) : name === "fn_outreach_known" ? (a.p_emails as string[]).flatMap((email) => [{ email, why: o.known?.[email] ?? "prospect" }]) : null)
  );
}
function fakeProvider(fail = false): { provider: OutreachProvider; mail: OutreachMail[] } {
  const mail: OutreachMail[] = [];
  return { mail, provider: { name: "Fake", from: "james@example.com", send: async (m) => { if (fail) throw new Error("not accepted"); mail.push(m); return { id: `m${mail.length}` }; }, readEvents: async () => null, lookUp: async () => null } };
}
const TUESDAY = new Date("2027-01-05T15:00:00Z");
const day = (n: number, minutes = 0) => new Date(TUESDAY.getTime() + n * 86_400_000 + minutes * 60_000);
const prospect = (tables: Record<string, Row[]>, i = 0) => tables.outreach_prospects[i] as unknown as Prospect;

/** Runs with Resend set up and its answers played back. Returns every request made to it. */
async function withResend(run: () => Promise<void>, answer: () => Response = () => Response.json({ id: "re_1" })): Promise<{ url: string; headers: Headers; body: Record<string, unknown> }[]> {
  const [realFetch, realFrom] = [globalThis.fetch, process.env.LEAD_NOTIFICATION_FROM];
  const calls: { url: string; headers: Headers; body: Record<string, unknown> }[] = [];
  Object.assign(process.env, { RESEND_API_KEY: "re_test", LEAD_NOTIFICATION_FROM: "VERUS <alerts@verusoperatingpartners.com>" });
  globalThis.fetch = async (url, init) => (calls.push({ url: String(url), headers: new Headers(init?.headers), body: init?.body ? JSON.parse(String(init.body)) : {} }), answer());
  try {
    await run();
  } finally {
    globalThis.fetch = realFetch;
    delete process.env.RESEND_API_KEY;
    if (realFrom === undefined) delete process.env.LEAD_NOTIFICATION_FROM;
    else process.env.LEAD_NOTIFICATION_FROM = realFrom;
  }
  return calls;
}
const FROM = '"James Vance, VERUS Operating Partners" <james@verusoperatingpartners.com>';
const FOOTER = "VERUS Operating Partners LLC, PO Box 237, Cambridge City, IN 47327";

test("an outreach email goes through Resend: its own sender, replies to the owner, unsubscribe headers and footer", async () => {
  const { db, tables } = world();
  const calls = await withResend(async () => assert.equal((await runOutreach(db, { now: TUESDAY })).sent, 1));
  assert.equal(calls.length, 1, "one email, and nothing else is asked of Resend");
  const [{ url, headers, body }] = calls;
  const token = prospect(tables).stop_token;
  assert.equal(url, "https://api.resend.com/emails");
  assert.deepEqual([body.from, body.to, body.reply_to, body.subject], [FROM, "p1@acme.com", "owner@example.com", "Subject 1"]);
  const extra = body.headers as Record<string, string>;
  assert.ok(extra["List-Unsubscribe"].endsWith(`/api/public/outreach/unsubscribe?token=${token}>`));
  assert.equal(extra["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(String(body.text).includes(FOOTER) && String(body.text).endsWith(`/unsubscribe/${token}`));
  assert.equal(body.html, undefined, "plain text: nothing to track with");
  assert.equal(headers.get("idempotency-key"), `outreach-${tables.outreach_messages[0].id}`);
  assert.deepEqual([tables.outreach_messages[0].provider, tables.outreach_messages[0].provider_id, tables.outreach_messages[0].status], ["Resend", "re_1", "sent"]);
});

test("an email Resend refuses is kept as failed, with its reason", async () => {
  const { db, tables } = world();
  await withResend(async () => assert.equal((await runOutreach(db, { now: TUESDAY })).sent, 0), () => Response.json({ name: "validation_error", message: "Not today", statusCode: 422 }, { status: 422 }));
  assert.deepEqual([tables.outreach_messages[0].status, tables.outreach_messages[0].error], ["failed", "Not today"]);
});

test("a test goes to the owner only, looks like the real one, and its links belong to nobody", async () => {
  const { db, tables } = world();
  const step = { id: "s", number: 1, subject: "For {{company}}", body: "Hi {{first_name}} {{link}}" };
  const [{ body }] = await withResend(async () => sendTest(db, step, { first_name: "Pat", company: "Acme" }, outreachProvider()));
  assert.deepEqual([body.from, body.to, body.reply_to, body.subject], [FROM, "owner@example.com", "owner@example.com", "Test: For Acme"]);
  assert.ok((body.headers as Record<string, string>)["List-Unsubscribe"].endsWith("token=test>"));
  assert.ok(String(body.text).includes(FOOTER) && !String(body.text).includes(prospect(tables).stop_token));
  assert.equal(tables.outreach_messages.length, 0);
  await assert.rejects(sendTest(db, step, null, null), OutreachError);
});

test("launch: allowed with one prospect and good emails, refused without either", async () => {
  await withResend(async () => {
    const { db, tables } = world({ status: "draft" });
    const provider = outreachProvider();
    assert.deepEqual(await launchProblems(db, "c1", provider), []);
    await setCampaign(db, "c1", "launch", "o", provider);
    assert.equal(tables.outreach_campaigns[0].status, "running");
    await assert.rejects(setCampaign(db, "c2", "launch", "o", provider), /Nobody is in it yet/);
    const bad = world({ status: "draft" });
    bad.tables.outreach_steps[1].body = "No link";
    await assert.rejects(setCampaign(bad.db, "c1", "launch", "o", provider), /Email 2/);
  });
  assert.equal(outreachProvider(), null, "no email key on the server");
  assert.deepEqual(await runOutreach(world().db, { now: TUESDAY }), { sent: 0, note: NOT_SET_UP });
});

test("looked up at Resend: delivered, bounced and spam are recorded, end the emails and pause the campaign", async () => {
  const { db, tables } = world({ people: ["p0", "p1", "p2", "p3"].map((id) => person(id)) });
  const states = ["delivered", "bounced", "complained", "sent"];
  tables.outreach_messages = states.map((_, i) => ({ id: `x${i}`, status: "sent", provider_id: `m${i}`, prospect_id: `p${i}`, campaign_id: "c1", enrollment_id: `e${i + 1}`, step: 1, sent_at: TUESDAY.toISOString(), checked_at: null, bounced_at: null, complained_at: null, delivered_at: null }));
  const asked: string[] = [];
  const provider = { ...fakeProvider().provider, lookUp: async (id: string) => (asked.push(id), eventOf(states[Number(id[1])], id)) };
  assert.equal(await checkReports(db, provider, day(0, 1)), 4);
  assert.deepEqual(asked, ["m0", "m1", "m2", "m3"]);
  assert.ok(tables.outreach_messages[0].delivered_at && tables.outreach_messages[1].bounced_at && tables.outreach_messages[2].complained_at);
  assert.deepEqual(tables.email_stops.map((s) => [s.email, s.reason]), [["p1@acme.com", "bounced"], ["p2@acme.com", "complained"]]);
  assert.deepEqual(tables.outreach_enrollments.map((e) => e.status), ["active", "stopped", "stopped", "active"]);
  assert.equal(tables.outreach_campaigns[0].status, "paused");
  assert.equal(await checkReports(db, provider, day(0, 5)), 0, "not again within ten minutes");
  assert.equal(await checkReports(db, provider, day(0, 12)), 2, "a dead address isn't asked about again");
  assert.equal(await checkReports(db, provider, day(40)), 0);
  assert.equal(await checkReports(db, null), 0);
  assert.equal(await checkReports(db, { ...provider, lookUp: async () => Promise.reject(new Error("down")) }, day(1)), 2, "a failed look-up is not fatal");
});

test("a look-up only reads", async () => {
  const calls = await withResend(async () => assert.deepEqual(await outreachProvider()!.lookUp("re_9"), { type: "complained", providerId: "re_9" }), () => Response.json({ id: "re_9", last_event: "complained" }));
  assert.equal(calls[0].url, "https://api.resend.com/emails/re_9");
});

test("Resend's reports: only with its signature, only about outreach, and only dead addresses count as bounced", () => {
  const [secret, from, at] = [`whsec_${Buffer.from("a test secret of some length").toString("base64")}`, "james@verusoperatingpartners.com", Date.parse("2027-01-05T15:00:00Z")];
  const read = (type: string, data: Row, o: { by?: string; secret?: string; late?: number } = {}) => {
    const body = JSON.stringify({ type, data: { email_id: "re_1", from: FROM, ...data } });
    const stamp = String(at / 1000);
    return readResendEvents(new Headers({ "svix-id": "msg_1", "svix-timestamp": stamp, "svix-signature": signature(o.by ?? secret, "msg_1", stamp, body) }), body, from, "secret" in o ? o.secret : secret, at + (o.late ?? 0));
  };
  assert.deepEqual(read("email.delivered", {}), [{ type: "delivered", providerId: "re_1" }]);
  assert.deepEqual(read("email.complained", { from }), [{ type: "complained", providerId: "re_1" }]);
  assert.deepEqual(read("email.bounced", { bounce: { type: "Permanent", message: "no such user" } }), [{ type: "bounced", providerId: "re_1", permanent: true, detail: "no such user" }]);
  assert.deepEqual(read("email.bounced", { bounce: { type: "Transient", message: "full" } }), [{ type: "bounced", providerId: "re_1", permanent: false, detail: "full" }]);
  assert.deepEqual(read("email.suppressed", { suppressed: { message: "bounced before" } }), [{ type: "bounced", providerId: "re_1", permanent: true, detail: "bounced before" }]);
  assert.deepEqual(read("email.opened", {}), []);
  for (const other of ["alerts@verusoperatingpartners.com", "James <james@another-site.com>"]) assert.deepEqual(read("email.bounced", { from: other, bounce: { type: "Permanent" } }), [], other);
  assert.equal(read("email.delivered", {}, { by: `whsec_${Buffer.from("somebody else").toString("base64")}` }), null);
  assert.equal(read("email.delivered", {}, { secret: undefined }), null);
  assert.equal(read("email.delivered", {}, { late: 6 * 60_000 }), null);
  assert.equal(readResendEvents(new Headers(), "{}", from, secret, at), null);
});

test("a sequence: day 0, 3 and 7, once each, with the unsubscribe headers, then done", async () => {
  const { db, tables } = world();
  const { provider, mail } = fakeProvider();
  const run = (now: Date) => runOutreach(db, { provider, now, random: () => 0.5 });
  assert.equal((await run(TUESDAY)).sent, 1);
  assert.equal((await run(day(0, 1))).note, "Waiting for the next send.");
  assert.equal((await run(day(1))).sent, 0, "day 1: nothing is due");
  assert.equal((await run(day(3))).sent, 1);
  assert.equal((await run(day(7))).sent, 1);
  assert.equal((await run(day(8))).sent, 0);
  assert.deepEqual(mail.map((m) => m.subject), ["Subject 1", "Subject 2", "Subject 3"]);
  const p = prospect(tables);
  assert.equal(mail[0].headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
  assert.ok(mail[0].headers["List-Unsubscribe"].includes(p.stop_token));
  assert.ok(mail[1].text.includes(`/go/${p.link_token}/2`) && mail[1].text.includes(`/unsubscribe/${p.stop_token}`));
  assert.ok(!/<img|<html/i.test(mail[0].text), "plain text: nothing to track with");
  assert.equal(tables.outreach_enrollments[0].status, "finished");
});

test("the day's limit holds, and nobody who became a lead, stopped or is a test address is emailed", async () => {
  const many = world({ people: Array.from({ length: 12 }, (_, i) => person(`p${i}`)) });
  const { provider, mail } = fakeProvider();
  for (let i = 0; i < 12; i++) {
    many.tables.outreach_settings[0].next_send_at = null;
    await runOutreach(many.db, { provider, now: day(0, i) });
  }
  assert.equal(mail.length, 10);

  const skip = world({ people: [person("lead"), person("stop"), person("test", "a@example.com"), { ...person("done"), replied_at: "2027-01-01" }], known: { "lead@acme.com": "lead", "stop@acme.com": "stopped" } });
  const f = fakeProvider();
  assert.equal((await runOutreach(skip.db, { provider: f.provider, now: TUESDAY })).sent, 0);
  assert.equal(f.mail.length, 0);
  assert.ok(skip.tables.outreach_enrollments.every((e) => e.status === "stopped"));
  assert.equal(skip.tables.outreach_settings[0].first_sent_on, null, "the weekly rise starts with the first real email");
});

test("an email that isn't accepted is tried three times, as the same email, then given up", async () => {
  const { db, tables } = world();
  const { provider } = fakeProvider(true);
  for (let i = 0; i < 4; i++) {
    tables.outreach_settings[0].next_send_at = null;
    await runOutreach(db, { provider, now: day(0, i * 40) });
  }
  assert.equal(tables.outreach_messages.length, 1);
  assert.deepEqual([tables.outreach_messages[0].attempts, tables.outreach_messages[0].status], [3, "failed"]);
  assert.equal(tables.outreach_enrollments[0].status, "stopped");
});

test("one campaign at a time; taking someone out before any email leaves no trace in it", async () => {
  const { db, tables } = world({ people: [person("p1"), { ...person("p2"), unsubscribed_at: "2027-01-01" }], known: {} });
  tables.outreach_enrollments = inCampaign = [];
  assert.deepEqual(await enroll(db, "c1", { prospectIds: ["p1", "p2"] }), { added: 1, left: { "already answered or stopped": 1 } });
  assert.equal((await enroll(db, "c1", { prospectIds: ["p1"] })).added, 0);
  await takeOut(db, "p1");
  assert.equal(tables.outreach_enrollments.length, 0);
  await assert.rejects(takeOut(db, "p1"), OutreachError);
  await assert.rejects(saveSteps(db, "c1", { steps: [{ number: 2, day_offset: 0, subject: "x", body: "{{link}}" }] }), /later than/);
  assert.equal(tables.outreach_steps[1].subject, "Subject 2", "nothing is saved when one email is wrong");
});

test("a reply ends the emails, is kept, and isn't a stop", async () => {
  const { db, tables } = world();
  await handleEvents(db, [{ type: "replied", email: " P1@Acme.com ", text: "Call me" }]);
  assert.equal(tables.outreach_enrollments[0].status, "stopped");
  assert.ok(tables.outreach_prospects[0].replied_at);
  assert.deepEqual(tables.outreach_events.map((e) => [e.kind, e.detail, e.campaign_id]), [["replied", "Call me", "c1"]]);
  assert.equal(tables.email_stops.length, 0);
  await markReplied(db, prospect(tables), null, false);
  assert.equal(tables.outreach_events.length, 1, "a second click adds nothing");
  await handleEvents(db, [{ type: "replied", email: "stranger@acme.com", text: "?" }]);
  assert.equal(tables.outreach_events.length, 1);
});

test("unsubscribe: for good, once, and only with a link we made", async () => {
  const { db, tables } = world();
  assert.equal(await unsubscribe(db, "nope"), false);
  assert.equal(await unsubscribe(db, prospectTokens().stop_token), false);
  const token = prospect(tables).stop_token;
  assert.ok(await unsubscribe(db, token));
  assert.ok(await unsubscribe(db, token));
  assert.deepEqual(tables.email_stops.map((s) => [s.email, s.reason]), [["p1@acme.com", "asked"]]);
  assert.equal(tables.outreach_events.filter((e) => e.kind === "unsubscribed").length, 1);
  assert.equal(tables.outreach_enrollments[0].status, "stopped");
});

test("bounces and spam reports stop the address; a full mailbox doesn't; too many pause the campaign", async () => {
  const { db, tables } = world({ people: [person("p1"), person("p2"), person("p3")] });
  tables.outreach_messages = ["p1", "p2", "p3"].map((p, i) => ({ id: `x${i}`, provider_id: `m${i}`, prospect_id: p, campaign_id: "c1", enrollment_id: `e${i + 1}`, step: 1, sent_at: "2027-01-05T15:00:00Z", bounced_at: null, complained_at: null, delivered_at: null }));
  await handleEvents(db, [{ type: "delivered", providerId: "m0" }, { type: "bounced", providerId: "m1", permanent: false, detail: "full" }, { type: "bounced", providerId: "not ours", permanent: true, detail: "" }]);
  assert.ok(tables.outreach_messages[0].delivered_at);
  assert.equal(tables.email_stops.length, 0);
  assert.equal(tables.outreach_campaigns[0].status, "running");
  await handleEvents(db, [{ type: "bounced", providerId: "m1", permanent: true, detail: "no such user" }, { type: "complained", providerId: "m2" }]);
  assert.deepEqual(tables.email_stops.map((s) => [s.email, s.reason]), [["p2@acme.com", "bounced"], ["p3@acme.com", "complained"]]);
  assert.equal(tables.outreach_campaigns[0].status, "paused");
  assert.match(String(tables.outreach_campaigns[0].pause_reason), /Paused automatically/);
});

test("opt-in: the lead and the prospect know each other, and the source is Outreach", async () => {
  const { db, tables } = world();
  tables.leads = [{ id: "l1", person_id: null }];
  const p = prospect(tables);
  const ref = await readRef(db, `${p.link_token}.2`);
  assert.deepEqual(touchOf(ref!), { first_source: "Outreach", utm_source: "outreach", utm_medium: "email", utm_campaign: "one", utm_content: "email-2" });
  await optIn(db, ref!, { id: "l1" });
  assert.equal(tables.outreach_prospects[0].lead_id, "l1");
  assert.ok(tables.outreach_prospects[0].opted_in_at);
  assert.equal(tables.outreach_enrollments[0].status, "stopped");
  for (const bad of [null, "", "x.1", `${prospectTokens().link_token}.1`]) assert.equal(await readRef(db, bad), null);
  assert.equal(touchOf((await readRef(db, `${p.link_token}.<b>`))!).utm_content, null);
});

test("a lead added with an API key is never followed up", async () => {
  const { db } = testDb({ email_stops: [], call_bookings: [], leads: [], opportunities: [{ id: "d", stage: "lead", lost_reason: null }] });
  assert.equal(await isStillWaiting(db, { id: "l", email: "a@b.com", opportunity_id: "d", quiet: true } as unknown as Lead), false);
});

test("the words built for a send are the words of the preview", () => {
  const mail = buildEmail({ number: 1, subject: "For {{company}}", body: "Hi {{first_name}} {{link}}" }, { first_name: null, company: "Acme", link_token: "L", stop_token: "S" });
  assert.equal(mail.subject, "For Acme");
  assert.ok(mail.text.startsWith("Hi there https://") && mail.text.includes("/go/L/1") && mail.text.endsWith("/unsubscribe/S"));
});
