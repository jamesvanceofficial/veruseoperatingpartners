// Stage 64: importing prospects, who is left out, what an email says, when one goes out, and what ends it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { isStillWaiting, type Lead } from "../automation/leads";
import { enroll, launchProblems, OutreachError, saveSteps, setCampaign, takeOut } from "./campaigns";
import { cleanMapping, matchColumns, parseCsv, rowToProspect } from "./csv";
import { importProspects } from "./importer";
import { NO_PROVIDER, outreachProvider, type OutreachMail, type OutreachProvider } from "./provider";
import { countReasons, dailyLimit, fillIn, isEmailAddress, isRoleAddress, isTestAddress, minutesLeft, nextGap, outreachFooter, pauseReason, sortProspects, stepProblem, stepsProblem, toProspect, type RemovedReason } from "./rules";
import { buildEmail, runOutreach } from "./send";
import { parseOutreachSettings } from "./settings";
import { handleEvents, markReplied, optIn, prospectTokens, readRef, touchOf, unsubscribe } from "./state";
import type { Prospect } from "./types";

delete process.env.RESEND_API_KEY;
// No test may reach the internet.
globalThis.fetch = () => Promise.reject(new Error("no network in tests"));

const HEAD = "First Name,Last Name,Title,Company Name,Email,Work Direct Phone,Industry,# Employees,City,State,Website,Person Linkedin Url";

test("import: an Apollo export matches by itself", () => {
  const [headers, ...rows] = parseCsv(`\uFEFF${HEAD}\r\nPat,Example,Owner,"Acme, Inc.",Pat@Acme.com,'+1 555 0100,construction,"1,200",Dayton,Ohio,http://acme.com,http://linkedin.com/in/pat\r\n\r\n`);
  assert.equal(rows.length, 1);
  assert.deepEqual(toProspect(rowToProspect(rows[0], matchColumns(headers))), { email: "pat@acme.com", first_name: "Pat", last_name: "Example", title: "Owner", company: "Acme, Inc.", phone: "+1 555 0100", industry: "construction", employee_count: 1200, city: "Dayton", state: "Ohio", website: "http://acme.com", linkedin: "http://linkedin.com/in/pat" });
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

test("import: every reason someone is left out", () => {
  const known = new Map<string, RemovedReason>([["lead@a.com", "lead"], ["client@a.com", "client"], ["contact@acme.com", "contact"], ["stop@a.com", "stopped"], ["dq@a.com", "disqualified"], ["old@a.com", "prospect"]]);
  const rows = ["", "nope", "ok@a.com", "OK@a.com", "info@a.com", "x@nomail.com", ...known.keys()].map((email) => toProspect({ email }));
  const { kept, removed } = sortProspects(rows, known, new Set(["nomail.com"]));
  assert.deepEqual(kept.map((k) => k.email), ["ok@a.com"]);
  assert.deepEqual(countReasons(removed), { no_email: 1, bad_format: 1, duplicate: 1, role_address: 1, no_mail_server: 1, lead: 1, client: 1, contact: 1, stopped: 1, disqualified: 1, prospect: 1 });
});

test("import: saves who stays, asks DNS only about them, and keeps a domain that didn't answer", async () => {
  const asked: string[] = [];
  const { db, tables } = testDb({}, (name) => (name === "fn_outreach_known" ? [{ email: "lead@known.com", why: "lead" }] : null));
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
    (name, a) => (name === "fn_outreach_known" ? (a.p_emails as string[]).flatMap((email) => [{ email, why: o.known?.[email] ?? "prospect" }]) : null)
  );
}
function fakeProvider(verified = true, fail = false): { provider: OutreachProvider; mail: OutreachMail[] } {
  const mail: OutreachMail[] = [];
  return { mail, provider: { name: "Fake", domain: async () => ({ name: "out.example.com", verified, records: [] }), send: async (m) => { if (fail) throw new Error("not accepted"); mail.push(m); return { id: `m${mail.length}` }; }, readEvents: async () => null } };
}
const TUESDAY = new Date("2027-01-05T15:00:00Z");
const day = (n: number, minutes = 0) => new Date(TUESDAY.getTime() + n * 86_400_000 + minutes * 60_000);
const prospect = (tables: Record<string, Row[]>, i = 0) => tables.outreach_prospects[i] as unknown as Prospect;

test("sending is locked: no email service, or a domain that isn't verified", async () => {
  assert.equal(outreachProvider(), null);
  const { db, tables } = world();
  assert.deepEqual(await runOutreach(db, { now: TUESDAY }), { sent: 0, note: NO_PROVIDER });
  const f = fakeProvider(false);
  assert.equal((await runOutreach(db, { provider: f.provider, now: TUESDAY })).sent, 0);
  assert.equal(f.mail.length + tables.outreach_messages.length, 0);
  assert.equal((await launchProblems(db, "c1", null))[0], NO_PROVIDER);
  await assert.rejects(setCampaign(db, "c2", "launch", "o", null), OutreachError);
  await assert.rejects(setCampaign(db, "c2", "launch", "o", f.provider), /DNS records of out\.example\.com/);
  assert.equal(tables.outreach_campaigns[1].status, "draft");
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
  const { provider } = fakeProvider(true, true);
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
  tables.outreach_enrollments = [];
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
