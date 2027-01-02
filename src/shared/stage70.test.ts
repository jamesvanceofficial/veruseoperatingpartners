// Stage 70, the pure parts: days and hours of a plan, what Twilio is told, the steps, and the words on Today.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { joinLines, respond, showPhone } from "@/modules/calls/twiml";
import { needWords, type NeedKind } from "@/modules/dashboard/needs";
import { receivedSplit, type Entry } from "@/modules/finance/rules";
import { inHours, parseStep, stepNow } from "@/modules/followups/rules";
import { closeMeterText, STAGE_STEP, stageOfStep, STEPS } from "@/modules/opportunities/path";
import { moveWords } from "@/modules/organizations/timeline";
import { pageNumber, rangeText, searchWords } from "./paging";

test("the path: seven steps, every stage has one, and the same mapping is in the database", () => {
  assert.deepEqual(STEPS.map((s) => s.label), ["New lead", "Assessment done", "Call booked", "Proposal sent", "Deposit paid", "In build", "Active client"]);
  const sql = readFileSync("supabase/migrations/0078_path_conversations_calls_followups_stage70.sql", "utf8");
  for (const [stage, step] of Object.entries(STAGE_STEP)) if (step > 1) assert.match(sql, new RegExp(`when '${stage}' then ${step}`));
  for (const s of STEPS) assert.ok(stageOfStep(s.step));
  assert.deepEqual([0, 1, 5, 7].map(closeMeterText), ["0 of 5 steps to a signed client", "1 of 5 steps to a signed client", "5 of 5 steps to a signed client", "5 of 5 steps to a signed client"]);
  assert.equal(moveWords("2:4:assessment_finished:proposal_sent"), "Moved to step 4: Proposal sent");
  assert.equal(moveWords("4:2:proposal_sent:assessment_finished"), "Moved back to step 2: Assessment done");
  assert.equal(moveWords("3:3:call_booked:lost"), "Moved to Lost");
});

test("follow-ups: due on the day, skipped a day later, sent in working hours where they live", () => {
  const start = "2027-01-01T15:00:00Z";
  assert.deepEqual(["2027-01-02T14:59:00Z", "2027-01-02T15:00:00Z", "2027-01-03T15:00:00Z", "2027-01-03T15:01:00Z"].map((t) => stepNow(start, 1, Date.parse(t))), ["not_yet", "due", "due", "too_late"]);
  assert.deepEqual(["2027-01-05T13:59:00Z", "2027-01-05T14:00:00Z", "2027-01-05T22:59:00Z", "2027-01-05T23:00:00Z"].map((t) => inHours(new Date(t), "America/New_York", 9, 18)), [false, true, true, false]);
  assert.equal(inHours(new Date("2027-01-05T14:00:00Z"), "America/Los_Angeles", 9, 18), false);
  assert.deepEqual(parseStep({ day: "3", kind: "text", brief: " Ask  one thing. " }), { ok: true, value: { day: 3, kind: "text", brief: "Ask one thing." } });
  for (const bad of [{ day: "", kind: "text", brief: "x" }, { day: 1.5, kind: "text", brief: "x" }, { day: -1, kind: "text", brief: "x" }, { day: 1, kind: "fax", brief: "x" }, { day: 1, kind: "email", brief: " " }]) assert.equal(parseStep(bad).ok, false, JSON.stringify(bad));
});

test("calls: what somebody typed can't change what Twilio is told, and the words are in order", () => {
  assert.equal(respond(), '<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  const line = (track: "inbound_track" | "outbound_track", sequence: number, body: string) => ({ track, sequence, said_at: `2027-01-01T10:00:0${sequence}Z`, body });
  assert.equal(joinLines([line("outbound_track", 2, "Hello"), line("inbound_track", 1, "Hi")], "out", "Them"), "James: Hi\nThem: Hello");
  assert.equal(joinLines([line("inbound_track", 1, "Hi")], "in", "Them"), "Them: Hi");
  assert.equal(showPhone("3055550148"), "(305) 555-0148");
});

test("recordings: staff only, and never kept by a browser or a proxy", () => {
  const route = readFileSync("src/app/api/calls/[id]/recording/route.ts", "utf8");
  assert.match(route, /requireStaff\(/);
  assert.match(route, /no-store/);
  const hook = readFileSync("src/app/api/hooks/twilio/route.ts", "utf8");
  assert.ok(hook.indexOf("isFromTwilio(") < hook.indexOf("callStep(admin") && hook.indexOf("isFromTwilio(") < hook.indexOf("await incomingCall("), "the signature comes first");
});

test("Do next: every kind of waiting thing is one plain sentence and a button to the place", () => {
  const kinds: NeedKind[] = ["call", "callback", "reply", "payment", "ticket", "followup", "review", "lead", "proposal", "task", "unbilled", "flag"];
  const sql = readFileSync("supabase/migrations/0079_dashboard_call_script_ad_names_stage72.sql", "utf8");
  for (const kind of kinds) {
    assert.ok(sql.includes(`'${kind}'`), kind);
    const w = needWords({ id: "1", rank: 1, kind, org_id: "o", name: "Acme", ref: "r", at: null, extra: kind === "followup" ? "email" : null });
    assert.ok(w.why && w.button && w.href!.startsWith("/"), kind);
    assert.match(w.line, /Acme/);
    assert.doesNotMatch(`${w.line} ${w.why}`, kind === "ticket" ? /undefined/ : /null|undefined/, kind);
  }
});

test("finance: the monthly number holds monthly money only", () => {
  const e = (amount: number, monthly: boolean, day = "2027-01-05") => ({ kind: "in", amount, monthly, day, lineId: "l" }) as unknown as Entry;
  assert.deepEqual(receivedSplit([e(1000, true), e(2500, false), e(-100, true), e(50, true, "2026-12-31")], "2027-01"), { monthly: 900, other: 2500 });
});

test("lists: the page in the address, and what it says", () => {
  assert.deepEqual([undefined, "", "0", "-2", "x", "3", ["4", "5"]].map(pageNumber), [1, 1, 1, 1, 1, 3, 4]);
  assert.equal(rangeText({ total: 3412, page: 1, rows: Array(50).fill(0) }), "1 to 50 of 3,412");
  assert.equal(rangeText({ total: 3412, page: 69, rows: Array(12).fill(0) }), "3,401 to 3,412 of 3,412");
  assert.equal(rangeText({ total: 0, page: 1, rows: [] }), "0 of 0");
  assert.equal(searchWords('a,b(c)"%*'), "a b c");
});

test("new tables: VERUS staff only, and nothing may be written by a login", () => {
  const sql = readFileSync("supabase/migrations/0078_path_conversations_calls_followups_stage70.sql", "utf8");
  for (const [, table] of sql.matchAll(/create table if not exists public\.(\w+)/g)) assert.ok(new RegExp(`'${table}'|on public\\.${table}\\b`).test(sql.slice(sql.indexOf("access: VERUS staff"))), table);
  assert.doesNotMatch(sql, /for (insert|update|delete|all)\b/i);
});

test("old addresses: each one still leads somewhere, and every new screen is staff only", () => {
  const config = readFileSync("next.config.ts", "utf8");
  for (const old of ["/today", "/organizations", "/marketing/leads", "/software-support"]) assert.ok(config.includes(`source: "${old}"`), old);
  for (const page of ["conversations/[id]", "marketing/leads/[id]", "crm-pipeline/[id]", "organizations/[id]/[tab]", "dashboard", "meetings", "subscriptions"]) assert.ok(existsSync(`src/app/(app)/${page}/page.tsx`), page);
  for (const page of ["clients", "crm-pipeline", "conversations", "subscriptions", "marketing/follow-ups"]) assert.match(readFileSync(`src/app/(app)/${page}/page.tsx`, "utf8"), /await require(StaffPage|Marketing|AdminPage)\(/, page);
  const routes = ["threads", "follow-ups", "calls"].flatMap((d) => readdirSync(`src/app/api/${d}`, { recursive: true }).filter((f) => String(f).endsWith("route.ts")).map((f) => `src/app/api/${d}/${f}`));
  assert.ok(routes.length >= 6);
  for (const r of routes) assert.match(readFileSync(r, "utf8"), /"staff"|"owner"|requireStaff\(|requireAdmin\(|followUpRoute(<[^(]*>)?\(/, r);
  assert.match(readFileSync("src/modules/followups/route.ts", "utf8"), /"staff"|"owner"|requireStaff/);
});
