// Stage 74: the lead form, one question per screen, as pure rules: every path, back, refresh, the ad's answer first, and the funnel counts.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { nextStep } from "../organizations/nextStep";
import { heroVideoFiles } from "../marketing/heroVideoFiles";
import { hasPrice } from "../assistant/rules";
import { buildCatalog } from "../marketingOps/attribution";
import { formByAd, formCounts, formRows } from "../marketingOps/formFunnel";
import type { ReportPerson } from "../marketingOps/types";
import { BUSINESS_TYPES, isQualified, readAnswers, ROLES, TEAM_SIZES } from "../qualify/rules";
import {
  answersIn, canSaveStart, companyIn, firstOpen, HURT_LABELS, HURT_REPLIES, hurtOfAd, hurtOrder, HURTS, hurtWords, NEW_FORM, problemsOn, QUESTIONS, readForm, ROLE_REPLIES, SENT, stepAfter, stepBefore, TEAM_REPLIES, TYPE_REPLIES,
  type FormState, type StepNumber,
} from "./steps";

const FULL: FormState = { step: 7, hurt: "jobs", hurtOther: "", role: "owner", teamSize: "6-20", businessType: "construction", businessTypeOther: null, website: "acme.com", companyName: "Acme", fullName: "Pat Example", email: "pat@example.com", phone: "(305) 555-0100" };
const walk = (f: FormState, next: typeof stepAfter, from: StepNumber) => {
  const seen: StepNumber[] = [from];
  for (let at = from; ; ) {
    const to = next({ ...f, step: at });
    if (to === at) return seen;
    seen.push((at = to));
  }
};

test("every path through the seven steps, forward and back", () => {
  for (const hurt of HURTS)
    for (const role of ROLES)
      for (const teamSize of TEAM_SIZES)
        for (const businessType of BUSINESS_TYPES) {
          const f: FormState = { ...FULL, hurt, hurtOther: "The phone never stops", role, teamSize, businessType, businessTypeOther: "Dog grooming" };
          const path = role === "none" ? [1, 2, 6, 7] : [1, 2, 3, 4, 5, 6, 7];
          assert.deepEqual(walk(f, stepAfter, 1), path);
          assert.deepEqual(walk(f, stepBefore, 7), [...path].reverse(), "Back goes the same way");
          for (const s of path) assert.deepEqual(problemsOn(s as StepNumber, f), {}, `step ${s}`);
          assert.equal(firstOpen(f), 7);
          assert.equal(hurtWords(f), hurt === "other" ? "The phone never stops" : HURT_LABELS[hurt]);
          const read = readAnswers({ ...answersIn(f) }, f.fullName, companyIn(f));
          assert.ok("answers" in read, "the server takes what the form sends");
          assert.equal(read.answers.teamSize, role === "none" ? null : teamSize, "nothing about a business from someone without one");
          assert.equal(companyIn(f), role === "none" ? "Pat Example" : "Acme");
        }
  assert.deepEqual(ROLES.map(isQualified), [true, true, false, false], "who counts as a fit is the rule from before");
});

test("a step isn't passed with something missing", () => {
  for (const s of [1, 2, 3, 4, 5, 6, 7] as StepNumber[]) assert.ok(Object.keys(problemsOn(s, NEW_FORM)).length, `step ${s}`);
  assert.ok(problemsOn(1, { ...FULL, hurt: "other", hurtOther: " " }).hurt);
  assert.ok(problemsOn(4, { ...FULL, businessType: "other", businessTypeOther: "7" }).businessType);
  assert.deepEqual(Object.keys(problemsOn(7, { ...FULL, phone: "", email: "pat@" })), ["phone", "email"]);
});

test("a refresh goes on where they stopped, and never past a hole", () => {
  const again = (f: unknown) => readForm(JSON.parse(JSON.stringify(f)));
  assert.deepEqual(again(FULL), FULL);
  for (const s of [1, 2, 3, 4, 5, 6, 7] as StepNumber[]) assert.equal(again({ ...FULL, step: s })!.step, s);
  assert.equal(again({ ...FULL, companyName: "" })!.step, 5);
  assert.equal(again({ ...FULL, hurt: "made up" })!.step, 1);
  assert.equal(again({ ...FULL, role: "none", step: 4 })!.step, 1, "a step they are never asked");
  assert.equal(again({ ...FULL, step: 99 })!.step, 1);
  for (const junk of [null, "x", 7]) assert.equal(readForm(junk), null);
});

test("nothing leaves the browser before a phone or an email is typed on the last step", () => {
  assert.ok(canSaveStart({ ...FULL, phone: "" }));
  assert.ok(canSaveStart({ ...FULL, email: "" }));
  assert.ok(!canSaveStart({ ...FULL, email: "pat@", phone: "305 555" }));
  assert.ok(!canSaveStart({ ...FULL, step: 6 }));
});

test("one true, plain line for every choice", () => {
  const lines = [...Object.values(HURT_REPLIES), ...Object.values(ROLE_REPLIES), ...Object.values(TEAM_REPLIES), ...Object.values(TYPE_REPLIES)];
  assert.equal(lines.length, 5 + 4 + 5 + 12);
  assert.equal(new Set(lines).size, lines.length, "each choice has its own");
  assert.equal(HURT_REPLIES.jobs, "That is usually a handoff problem, and it is fixable.");
  for (const l of lines) {
    assert.ok(l.length <= 80, l);
    assert.ok(!/\d|[$%—]/.test(l) && !hasPrice(l), l);
    assert.ok(!/\b(guarantee|promise|we run|we'll run|run your|always|never)\b/i.test(l), l);
  }
  assert.ok(!/\bdon't worry|trust us\b/i.test(lines.join(" ")));
  assert.equal(QUESTIONS[1], "What is hurting most right now?");
});

test("the pain point their ad is about comes first, and nothing is preselected", () => {
  const cases: [string | null, string | null][] = [["Leads dried up", "leads"], ["Jobs getting lost", "jobs"], ["Jobs getting lost - ad", "jobs"], ["Dispatch from a whiteboard", "jobs"], ["Invoice goes out late - ad", "invoices"], ["First ad set (now off)", null], ["VOP - Leads - Start Page", null], [null, null]];
  for (const [name, hurt] of cases) {
    assert.equal(hurtOfAd(name), hurt, String(name));
    const order = hurtOrder(hurtOfAd(name));
    assert.deepEqual([...order].sort(), [...HURTS].sort(), "the same five");
    assert.equal(order[0], hurt ?? "leads");
    assert.equal(order.at(-1), "other");
  }
  assert.equal(NEW_FORM.hurt, null);
});

const who = (id: string, formStep: number, over: Partial<ReportPerson> = {}): ReportPerson => ({ id, steps: {}, answers: [], score: null, band: null, leadDay: null, disqualified: false, monthly: 0, categories: [], utmCampaign: null, utmContent: null, formStep, ...over });

test("the form as a funnel: never goes up, adds up by ad, and has no cap", () => {
  const ad = { utmCampaign: "c1", utmTerm: "s1", utmContent: "a1" };
  const people = [
    who("1", 1), who("2", 4, ad), who("3", 7, ad), who("4", SENT, { ...ad, steps: { next_assessment: "2027-01-02" } }), who("5", SENT, { steps: { next_booking: "2027-01-02" } }),
    who("6", 0, { steps: { next_booking: "2027-01-02" } }), who("4", SENT, ad), who("7", 2, { utmSource: "outreach", utmCampaign: "x" }),
  ];
  const all = formCounts(people);
  assert.deepEqual(all, { reached: [6, 5, 4, 4, 3, 3, 3], finished: 2, assessment: 1, booking: 1 });
  const rows = formRows(all);
  assert.deepEqual(rows.map((r) => r.lost), [null, 1, 1, 0, 1, 0, 0, 1]);
  assert.equal(rows.at(-1)!.label, "Sent the form");
  const catalog = buildCatalog({ campaigns: [], adSets: [], ads: [], visitors: [], people, names: [{ kind: "ad", key: "a1", name: "Jobs getting lost - ad" }] as never });
  const ads = formByAd(people, catalog);
  assert.deepEqual(ads.map((a) => a.name), ["Jobs getting lost - ad", "Outreach emails", "Not from an ad"]);
  assert.deepEqual(all.reached.map((_, i) => ads.reduce((s, a) => s + a.counts.reached[i], 0)), all.reached);
  const many = Array.from({ length: 2500 }, (_, i) => who(`m${i}`, (i % SENT) + 1));
  assert.equal(formCounts(many).reached[0], 2500);
});

test("the entry video shows only once both files are there", () => {
  const root = mkdtempSync(join(tmpdir(), "zz-hero-"));
  try {
    mkdirSync(join(root, "videos", "hero"), { recursive: true });
    const put = (name: string) => writeFileSync(join(root, "videos", "hero", name), "x");
    assert.equal(heroVideoFiles(root), null);
    put("entry.mp4");
    put("entry.jpg");
    assert.equal(heroVideoFiles(root), null, "half of it is not enough");
    put("entry.webm");
    assert.deepEqual(heroVideoFiles(root), { mp4: "/videos/hero/entry.mp4", webm: "/videos/hero/entry.webm", poster: "/videos/hero/entry.jpg" });
  } finally {
    rmSync(root, { recursive: true });
  }
});

test("someone who never finished: their page says to call, and the ads hear nothing of them", () => {
  const step = nextStep({ orgId: "x", step: 1, place: "started", automatic: false, call: null, callHeld: false, waiting: false, proposal: null, assessmentReady: false, paymentLate: false, packageId: null });
  assert.match(step.line, /never sent it/);
  assert.match(step.line, /nothing goes out by itself/);
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  const form = read("../marketing/LeadForm.tsx");
  assert.deepEqual(form.match(/reportLead\([^)]*\)/g), ["reportLead(payload?.data?.newLead)"], "only what the server says is a new, qualified lead");
  assert.ok(form.indexOf("reportLead(payload") > form.indexOf("if (res.ok)"), "and only once the form is sent");
  for (const p of ["./saved.ts", "./starts.ts", "../../app/api/public/form-start/route.ts", "../marketing/NextStep.tsx"]) assert.ok(!read(p).includes("reportLead"), p);
  assert.ok(!/queueEmail|sendMail|queueText|notify/.test(read("./starts.ts") + read("../../app/api/public/form-start/route.ts")));
});
