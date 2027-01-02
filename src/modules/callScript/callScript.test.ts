// Stage 72, the pure parts: the call script, Do next, and names for ads.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { BUSINESS_TYPES } from "@/modules/qualify/rules";
import { hasPrice } from "@/modules/assistant/rules";
import { doNext, lateSubscriptions, needWords, type Need, type NeedRow } from "@/modules/dashboard/needs";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { buildCatalog } from "@/modules/marketingOps/attribution";
import { cameFrom, checkName, nameFinder, NOT_LOADED } from "@/modules/marketingOps/names";
import { formatPhone } from "@/shared/phone";
import { BY_AD, BY_AREA, closestExample } from "./lines";
import { buildScript, countTries, DEFAULT_WORDS, liveParts, PARTS, parseWords, properName, sayTime, whenWords, withChanges, type Facts, type Script } from "./script";

/** The ten assessment areas, as seeded in the database. */
const BOTTLENECKS = ["Operations", "Systems", "People", "Leadership", "Sales", "Finance", "Technology", "Marketing", "Vision", "Enterprise Readiness"];
const NOW = new Date("2027-01-01T20:00:00Z");
const base: Facts = {
  contactName: "Dana Example", company: "Acme roofing", cameAt: "2027-01-01T15:00:00Z", zone: "America/Chicago", zoneKnown: true, ownerZone: "America/New_York", ad: "Invoice goes out late", adSetId: "120254731003530666",
  score: 68, band: "Growth Company", assessed: true, weakest: [{ name: "Leadership", score: 0 }, { name: "People", score: 5 }, { name: "Technology", score: 5 }], hurts: "Jobs slip when it rains", businessType: "home_services", businessTypeLabel: "Home and property services", teamLabel: "2 to 5",
  times: ["2027-01-04T15:00:00Z", "2027-01-05T20:30:00Z"], phone: "16625550196", email: "d@example.com",
};
const bare: Facts = { ...base, contactName: "SAM  EXAMPLE", company: "SAM EXAMPLE TRUCKING", score: null, band: null, assessed: false, weakest: [], ad: "Jobs getting lost", adSetId: "120254731023610666", businessType: "transportation" };
const all = (s: Script): string => [s.goal, ...s.steps.flatMap((x) => x.lines.map((l) => l.say)), ...s.push.map((x) => x.say), s.voicemail, s.text].join("\n");

test("script: filled for a lead with a finished assessment, nine steps in order", () => {
  const s = buildScript(DEFAULT_WORDS, base, NOW);
  assert.equal(s.steps.length, 9);
  assert.equal(s.steps[0].lines[0].say, "Hi Dana, this is James Vance with VERUS Operating Partners. You took our business assessment for Acme roofing today. I have your results in front of me. Do you have a few minutes?");
  assert.equal(s.steps[0].lines[1].say, "No problem. Is Monday at 9:00 AM or Tuesday at 2:30 PM better?");
  assert.equal(s.steps[0].lines[2].say, "Leadership came back lowest. That usually means every decision still lands on you.");
  assert.equal(s.steps[2].lines[0].say, "What is the one decision you wish you never had to make again?");
  assert.equal(s.steps[2].lines[1].say, BY_AD["120254731003530666"].question, "the ad they clicked is asked about too");
  assert.match(s.steps[6].lines[0].say, /^Here is what I would fix first: .+\. We build it, we fix what is broken around it, and you run it\. We have done this for W2D LeadFlow/);
  assert.match(s.steps[7].lines[0].say, /Does Monday at 9:00 AM or Tuesday at 2:30 PM work\?$/);
  assert.match(s.push[0].say, /Monday at 9:00 AM or Tuesday at 2:30 PM\?$/);
});

test("script: without an assessment no line speaks of one", () => {
  const s = buildScript(DEFAULT_WORDS, bare, NOW);
  assert.match(s.steps[0].lines[0].say, /^Hi Sam, .+ You sent us your details for Sam Example Trucking today\. Do you have a few minutes\?$/);
  assert.equal(s.steps[0].lines[2].say, "You clicked on jobs getting lost. Tell me about the last one that slipped.");
  assert.equal(s.steps[2].lines[0].say, "How does a job get from the first call to the person doing it today?");
  assert.doesNotMatch(all(s), /assessment|results|score/i);
  assert.match(all(s), /RBL Safety/);
});

test("script: the assistant's lines take the place of the prepared ones, and only those", () => {
  const s = buildScript(DEFAULT_WORDS, base, NOW, { reason: "You said quotes sit for days.", question: "Who sends the quote today?" });
  assert.equal(s.steps[0].lines[2].say, "You said quotes sit for days.");
  assert.equal(s.steps[2].lines[0].say, "Who sends the quote today?");
  assert.deepEqual(s.steps[7], buildScript(DEFAULT_WORDS, base, NOW).steps[7]);
});

test("script: a blank that can't be filled is never read out", () => {
  const s = buildScript(DEFAULT_WORDS, { ...bare, contactName: null, cameAt: null, times: [], ad: null, adSetId: null, businessType: null }, NOW);
  const left = [...all(s).matchAll(/\[[^\]]+\]/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(left)].sort(), ["[problem]", "[their number]", "[their words]"]);
  assert.match(s.steps[0].lines[0].say, /^Hi there, /);
  assert.match(s.steps[7].lines[0].say, /What day and time works for you\?$/);
  assert.doesNotMatch(all(s), /undefined|null| {2}/);
});

test("script: for every area, ad and business type there is a prepared pair, with no price and no invented client", () => {
  assert.deepEqual(Object.keys(BY_AREA).sort(), [...BOTTLENECKS].sort());
  assert.equal(Object.keys(BY_AD).length, 4);
  const real = PLATFORMS.map((p) => p.name);
  for (const type of [...BUSINESS_TYPES, null]) assert.ok(real.some((n) => closestExample(type).startsWith(n)), String(type));
  assert.match(closestExample("security"), /^RBL Safety/);
  assert.match(closestExample("construction"), /^W2D LeadFlow/);
  assert.match(closestExample("retail"), /^etrax/);
  assert.match(closestExample("restaurant"), /^Radiant Moments/);
  for (const facts of [...Object.keys(BY_AREA).map((name) => ({ ...base, weakest: [{ name, score: 1 }] })), ...Object.keys(BY_AD).map((adSetId) => ({ ...bare, adSetId })), ...BUSINESS_TYPES.map((businessType) => ({ ...base, businessType }))]) {
    const words = all(buildScript(DEFAULT_WORDS, facts, NOW));
    assert.equal(hasPrice(words), false);
    assert.doesNotMatch(words, /\$|%|\d+x\b|testimonial|guarantee|we run (it|your)|—/i);
    const said = /We have done this for ([^,]+),/.exec(words)?.[1];
    assert.ok(real.includes(said!), said);
  }
});

test("master script: changes are kept apart, prices and unknown blanks are refused, an empty form puts it back", () => {
  assert.deepEqual(parseWords({}), { ok: true, value: {} });
  assert.deepEqual(parseWords({ frame: "Ready?" }), { ok: true, value: { frame: "Ready?" } });
  assert.equal(withChanges({ frame: "Ready?", nonsense: "x" }).frame, "Ready?");
  assert.equal("nonsense" in withChanges({ nonsense: "x" }), false);
  for (const bad of ["It costs $5,000.", "About 300 dollars a month.", "Hi [nme]", " "]) assert.equal(parseWords({ frame: bad }).ok, false, bad);
  for (const p of PARTS) assert.equal(parseWords({ [p.key]: p.text }).ok, true, p.key);
});

test("script: what is typed during the call fills step 6", () => {
  const back = buildScript(DEFAULT_WORDS, base, NOW).steps[5].lines[0].say;
  const say = (hurts: string, number: string) => liveParts(back, { hurts, number, wants: "", deciders: "" }).map((p) => (p.blank ? `<${p.text}>` : p.text)).join("");
  assert.equal(say("", ""), "So what I am hearing is <problem>, it costs you about <their number>, and what you want is <their words>. Did I get that right?");
  assert.match(say("jobs slip.", "10 hours a week"), /hearing is jobs slip, it costs you about 10 hours a week,/);
});

test("script: days, times and names the way they are said", () => {
  assert.deepEqual(["2027-01-01T06:30:00Z", "2026-12-31T20:00:00Z", "2026-12-28T20:00:00Z"].map((t) => whenWords(t, "America/Chicago", NOW)), ["today", "yesterday", "on December 28"]);
  assert.equal(sayTime("2027-01-02T16:00:00Z", "America/Chicago", NOW), "tomorrow at 10:00 AM");
  assert.equal(sayTime("2027-01-12T16:00:00Z", "America/Chicago", NOW), "Tuesday, January 12 at 10:00 AM");
  assert.deepEqual(["SAM EXAMPLE TRUCKING", "Acme roofing", "RBL", "JKL SERVICES LLC"].map(properName), ["Sam Example Trucking", "Acme roofing", "RBL", "JKL Services LLC"]);
});

test("tries: counted since something last came of a call, on different days", () => {
  const c = (outcome: "no_answer" | "booked" | "call_back", outcome_at: string) => ({ outcome, outcome_at });
  assert.deepEqual(countTries([c("no_answer", "2027-01-01T15:00:00Z"), c("no_answer", "2027-01-01T16:00:00Z"), c("no_answer", "2027-01-02T15:00:00Z")], "America/New_York"), { tries: 3, days: 2 });
  assert.deepEqual(countTries([c("no_answer", "2027-01-03T15:00:00Z"), c("call_back", "2027-01-02T15:00:00Z"), c("no_answer", "2027-01-01T15:00:00Z")], "America/New_York"), { tries: 1, days: 1 });
});

test("Do next: at most seven, in the order that moves money soonest, and finished things make room", () => {
  const row = (kind: NeedRow["kind"], rank: number, i = 0): Need => needWords({ id: `${kind}${i}`, rank, kind, org_id: "o", name: "Acme", ref: "r", at: null, extra: kind === "payment" ? "$1,200.00" : "2", phone: "6625550196", score: 68 });
  const rows = [row("call", 1), row("reply", 2), row("lead", 3), row("followup", 4), row("proposal", 5), row("payment", 6), row("task", 8), row("unbilled", 9)];
  const setup = ["plans", "model"].map((id) => ({ id, rank: 20, line: id, why: "", button: "x", href: "/" }));
  const late = lateSubscriptions({ count: 2, monthly: 90 });
  const first = doNext({ rows, total: rows.length }, late, setup);
  assert.deepEqual(first.shown.map((n) => n.id), ["call0", "reply0", "lead0", "followup0", "proposal0", "payment0", "past-due"]);
  assert.equal(first.more, 4);
  assert.deepEqual(doNext({ rows: [], total: 0 }, null, setup), { shown: setup, more: 0 });
  assert.deepEqual(doNext({ rows: rows.slice(1), total: rows.length - 1 }, late, setup).shown.at(-1)!.id, "task0");
  assert.equal(row("lead", 3).button, "Call (662) 555-0196");
  assert.match(row("lead", 3).why, /68 of 100/);
  assert.match(row("lead", 3).href!, /#script$/);
  assert.equal(row("payment", 6).line, "Acme has a late payment of $1,200.");
  assert.equal(late!.line, "2 subscriptions are past due, $90 a month in total.");
  assert.equal(lateSubscriptions({ count: 1, monthly: 9 }, "trading")!.href, "/finance/clients?tab=trading");
  assert.equal(lateSubscriptions({ count: 0, monthly: 0 }), null);
});

// ---------- names ----------

const META_ID = /\d{15,}/;
test("names: a Meta ID is never a label", () => {
  const find = nameFinder([{ key: "120254731023610666", kind: "ad_set", tag: null, name: "Jobs getting lost" }]);
  const ids = { source: "facebook", campaign: "120254673881160666", ad: "120254711436380666" };
  assert.deepEqual(cameFrom({ ...ids, adSet: "120254731023610666" }, find), { campaign: NOT_LOADED, ad: "Jobs getting lost" });
  assert.deepEqual(cameFrom({ ...ids, adSet: "999999999999999999" }, find), { campaign: NOT_LOADED, ad: NOT_LOADED });
  assert.equal(checkName("120254731023610666").ok, false);

  const person = { id: "p", firstSeen: "2027-01-01", source: "facebook", utmCampaign: "120254673881160666", utmTerm: "120254731003500666", utmContent: "120254731003410666" };
  const catalog = buildCatalog({ people: [person], campaigns: [], adSets: [], ads: [], daily: [], visitors: [], names: [] } as never);
  const labels = [...catalog.campaigns, ...catalog.adSets, ...catalog.ads].map((x) => x.name);
  assert.ok(labels.length >= 1);
  for (const label of labels) assert.doesNotMatch(label, META_ID);
});

test("names: no screen writes a campaign, ad set or ad code from a link as text", () => {
  const files = readdirSync("src", { recursive: true }).map(String).filter((f) => f.endsWith(".tsx"));
  for (const f of files) {
    const code = readFileSync(`src/${f}`, "utf8");
    assert.doesNotMatch(code, />\s*\{[^{}]*\b(?:utm_(?:campaign|content|term)|campaign_id|adset_id|ad_id)\b[^{}]*\}\s*</, f);
    assert.doesNotMatch(code, />[^<{]*\d{15,}/, f);
  }
});

test("phones: one way to write them", () => {
  for (const v of ["16625550196", "+1 662-555-0196", "6625550196", "(662) 555-0196"]) assert.equal(formatPhone(v), "(662) 555-0196");
});

test("somebody on a list: the cold opening, the same nine steps, and nothing about a form or an assessment", () => {
  const cold: Facts = { ...base, company: "Acme Roofing", cameAt: null, ad: null, adSetId: null, score: null, band: null, assessed: false, weakest: [], hurts: null, businessType: "home_services", businessTypeLabel: "Roofing", cold: { list: "Ohio roofers", forWhat: "Missed calls and slow follow-up.", whyFit: null, place: null } };
  const s = buildScript(DEFAULT_WORDS, cold, NOW);
  assert.equal(s.steps[0].lines[0].say, "Hi Dana, this is James Vance with VERUS Operating Partners. I work with roofing owners on missed calls and slow follow-up. Did I catch you at a bad time?");
  assert.deepEqual(s.steps.map((x) => x.title), buildScript(DEFAULT_WORDS, base, NOW).steps.map((x) => x.title));
  assert.doesNotMatch(all(s), /assessment|your details|our form|reach out|\[(?!problem|their)/i);
  const bare2 = buildScript(DEFAULT_WORDS, { ...cold, contactName: null, company: "", businessTypeLabel: null, times: [], cold: { list: null, forWhat: "Plans from $500", whyFit: null, place: null } }, NOW);
  assert.match(bare2.steps[0].lines[0].say, /^Hi there, .* I work with business owners on the systems and processes that keep the company running without them\. Did/);
  assert.ok(!hasPrice(all(bare2)));
  assert.equal(buildScript(DEFAULT_WORDS, { ...cold, businessTypeLabel: "HVAC and Plumbing" }, NOW).steps[0].lines[0].say.includes("HVAC and plumbing owners"), true);
  assert.ok(parseWords({ open_cold: "Hello [name], about [what the list was built for]?" }).ok);
});

test("Do next: a call back to somebody on a list opens their own script", () => {
  const n = needWords({ id: "callback:1", rank: 1, kind: "callback", org_id: null, name: "Dana", ref: "p1", at: null, extra: "prospect", phone: "+16625550196" });
  assert.deepEqual([n.button, n.href], ["Call (662) 555-0196", "/marketing/outreach/prospects/p1/call"]);
});
