// Stage 76: what an AI connection's words and limits are made of. What it does with a database is in shared/flows.lists.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Entry } from "@/modules/finance/rules";
import { sumResults, type ListResult } from "@/modules/outreach/results";
import { needWords } from "@/modules/dashboard/needs";
import { argumentProblem, OPERATIONS } from "../operations";
import { readChange } from "./connections";
import { operationsFor, plainAsked } from "./call";
import { connectGuide, guideText } from "./guide";
import { AI_OPERATIONS, readAgreement } from "./operations";
import { toPdf, wrap } from "./pdf";
import { PERSON_FIELDS, readPerson, refusal } from "./people";
import { readPost } from "./post";

const MUSE = { name: "Muse AI", per_minute: 60, per_day: 2000, warm_leads: false };

test("an AI connection has its own short list, and nothing that sends, launches, deletes or exports", () => {
  const ai = { id: "k", name: "Muse AI", permissions: ["lists" as const], ai: { id: "c", name: "Muse AI", warmLeads: false } };
  const names = operationsFor(ai).map((o) => o.name);
  assert.ok(!names.includes("add_warm_lead") && operationsFor({ ...ai, ai: { ...ai.ai, warmLeads: true } }).some((o) => o.name === "add_warm_lead"));
  for (const n of names) assert.ok(!OPERATIONS.some((o) => o.name === n), `${n} isn't one of the ordinary operations`);
  assert.ok(AI_OPERATIONS.every((o) => o.method !== ("DELETE" as string) && !/send|launch|delete|export|email_|text_|campaign|setting/.test(o.name)));
});

test("the instructions: every thing it can do with an example that passes the real checks, and never a key", () => {
  const text = guideText(connectGuide({ ...MUSE, warm_leads: true }, "https://site.example.com"));
  for (const o of AI_OPERATIONS) {
    assert.ok(text.includes(`tool: ${o.name}`), o.name);
    assert.equal(argumentProblem(o, o.example.send), null, `the example of ${o.name}`);
  }
  for (const f of Object.keys(PERSON_FIELDS)) assert.ok(text.includes(`- ${f}:`), f);
  for (const a of ["/api/v1", "/api/mcp", "/api/hooks/ai"]) assert.ok(text.includes(`https://site.example.com${a}`), a);
  assert.ok(text.includes("60 calls a minute and 2,000 calls a day") && text.includes("YOUR_KEY"));
  assert.ok(!/vck_/.test(text));
  assert.ok(!guideText(connectGuide(MUSE, "https://x")).includes("tool: add_warm_lead"));
});

test("the PDF: readable, every line inside the page, and no key", () => {
  const blocks = connectGuide(MUSE, "https://site.example.com");
  const pdf = new TextDecoder().decode(toPdf(blocks, "Connect Muse AI"));
  assert.ok(pdf.startsWith("%PDF-1.4") && pdf.endsWith("%%EOF\n") && !/vck_/.test(pdf));
  const start = Number(/startxref\n(\d+)/.exec(pdf)![1]);
  assert.equal(pdf.slice(start, start + 4), "xref");
  for (const m of pdf.matchAll(/BT \/F\d ([\d.]+) Tf ([\d.]+) ([\d.]+) Td \(((?:\\.|[^\\)])*)\) Tj/g)) {
    assert.ok(Number(m[2]) + m[4].replace(/\\(.)/g, "$1").length * Number(m[1]) * 0.6 <= 612 - 53, m[4]);
    assert.ok(Number(m[3]) >= 29);
  }
  assert.deepEqual(wrap("aaa bbb ccccccc", 5), ["aaa", "bbb", "ccccc", "cc"]);
});

test("a person: our names, other tools' names, and whatever else was sent", () => {
  const p = readPerson({ "Email Address": " PAT@Acme.com ", "Full Name": "Pat Example", company: "Acme", industry: "Roofing", employees: "2 to 20", source_url: "https://x", "Crew size": 4, tags: ["a", "b"], other_details: { license: true } });
  assert.deepEqual([p.email, p.first_name, p.last_name, p.company, p.industry, p.team_size, p.employee_count, p.found_at], ["pat@acme.com", "Pat", "Example", "Acme", "Roofing", "2 to 20", null, "https://x"]);
  assert.deepEqual(p.extra, { license: "Yes", "Crew size": "4", tags: "a, b" });
  assert.equal(readPerson({ email: { a: 1 } }).email, "");
  assert.equal(readPerson({ constructor: "x", email: "a@b.co" }).email, "a@b.co");
  assert.equal(Object.keys(readPerson(Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, "v"]))).extra).length, 30);
});

test("a refusal never says that someone is a lead or a client", () => {
  assert.equal(new Set((["lead", "client", "contact"] as const).map(refusal)).size, 1);
  assert.ok(!/lead|client/i.test(refusal("lead")));
});

test("proof of agreement: all of it or none", () => {
  const now = new Date("2027-01-02T12:00:00Z");
  const good = { agreed_at: "2027-01-01T10:00:00Z", agreed_where: "https://x", agreed_words: "I agree to receive texts and emails from VERUS." };
  assert.ok(readAgreement(good, now).consent);
  for (const bad of [{}, { ...good, agreed_at: "2028-01-01" }, { ...good, agreed_at: "yesterday" }, { ...good, agreed_where: "" }, { ...good, agreed_words: "I agree to receive emails from VERUS." }, { ...good, agreed_words: "yes" }]) assert.equal(readAgreement(bad, now).consent, null, JSON.stringify(bad));
});

test("the post address: one or many, and always onto a named list", () => {
  assert.deepEqual(readPost({ list: "A", email: "x" }), { list: "A", listId: undefined, builtFor: undefined, people: [{ email: "x" }] });
  assert.match(String(readPost({ email: "x" })), /which list/);
  assert.match(String(readPost([])), /JSON object/);
  assert.match(String(readPost({ list: "A", people: Array(501).fill({}) })), /At most 500/);
});

test("the log names what was asked for without codes", () => {
  assert.equal(plainAsked("POST /lists/4935e086-cc50-4f0c-9c70-5cab54dfc4b9/export"), "lists export");
  assert.equal(plainAsked("send_email"), "send email");
});

test("limits and switches: whole numbers inside the range", () => {
  assert.deepEqual(readChange({ per_minute: "30", active: false }), { per_minute: 30, active: false });
  for (const bad of [{ per_minute: 0 }, { per_day: 1.5 }, { per_day: 1e9 }, { active: "no" }, { name: " " }, {}]) assert.equal(typeof readChange(bad), "string", JSON.stringify(bad));
});

test("totals: a business that came from two lists is paid for once", () => {
  const list = (id: string, orgs: string[], connectionId: string | null = "c"): ListResult => ({ id, name: id, builder: "B", connectionId, archived: false, campaigns: [], people: 10, sent: 1, delivered: 1, replies: 0, unsubscribes: 0, optIns: 0, calls: 0, reached: 0, walkthroughs: 0, leads: 1, owners: 1, booked: 0, clients: 0, money: null, orgs });
  const entries = [{ kind: "in", orgId: "o1", amount: 100 }, { kind: "out", orgId: "o1", amount: 30 }, { kind: "in", orgId: "zz", amount: 7 }] as Pick<Entry, "kind" | "orgId" | "amount">[];
  const r = sumResults([list("a", ["o1"]), list("b", ["o1"]), list("x", [], null)], entries, { c: 15 }, true);
  assert.deepEqual([r.byConnection.get("c")!.money, r.byConnection.get("c")!.people, r.byConnection.get("c")!.sent, r.total.sent], [100, 15, 2, 3]);
  assert.equal(sumResults([list("a", ["o1"])], entries, {}, false).total.money, null);
});

test("Do next: one person, a list name with a colon", () => {
  const row = { id: "list:1", rank: 7, kind: "list" as const, org_id: null, name: "Muse AI: Ohio: roofers", ref: "1", at: null, extra: "1:new" };
  assert.equal(needWords(row).line, "New list from Muse AI: Ohio: roofers, 1 person.");
});
