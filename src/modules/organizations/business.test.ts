// Stage 65: one page per business. Where old links land, what is said about a status, and what is offered next.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { testDb } from "@/shared/testDb";
import { disqualify, requalify } from "../opportunities/disqualify";
import { handMoveProblem } from "../opportunities/stageTransition";
import { mainRecord, statusReason } from "../opportunities/status";
import { createProposalFromDeal, getDealProposalState } from "../proposals/data";
import { nextStep, type NextStepInput } from "./nextStep";
import { businessUrl, oldPageUrl, SECTIONS } from "./tabs";

test("old addresses land on the business page, at the right section", () => {
  assert.equal(businessUrl("o1"), "/organizations/o1");
  for (const [page, section] of [["contacts", "about"], ["logins", "about"], ["opportunities", "next"], ["assessments", "assessment"], ["meetings", "calls"], ["build-packages", "build"], ["projects", "build"], ["tasks", "build"], ["subscription", "support"], ["support-tickets", "support"]]) assert.equal(oldPageUrl("o1", page), `/organizations/o1#${section}`);
  assert.equal(oldPageUrl("o1", "documents"), "/organizations/o1");
  for (const page of ["crm-pipeline/[id]", "marketing/leads/[id]", "organizations/[id]/contacts", "organizations/[id]/[tab]"]) assert.match(readFileSync(`src/app/(app)/${page}/page.tsx`, "utf8"), /redirect|toSection/, page);
  const page = readFileSync("src/app/(app)/organizations/[id]/page.tsx", "utf8");
  const at = SECTIONS.map((s) => page.search(new RegExp(`id="${s.id}"`)));
  assert.ok(at.every((n) => n > 0), "every section is on the page");
  assert.deepEqual(at, [...at].sort((a, b) => a - b), "in order");
});

test("a status always says why, who and when", () => {
  const at = "2026-12-28T10:00:00Z";
  const lost = { stage: "lost", lost_reason: "Disqualified: company name was not a business name" };
  const auto = statusReason(lost, { reason: "company name was not a business name", automatic: true, by: null, at })!;
  assert.deepEqual([auto.label, auto.text, auto.who, auto.at, auto.automatic], ["Not a fit", "Not a fit automatically: company name was not a business name.", "Set automatically", at, true]);
  const hand = statusReason({ stage: "lost", lost_reason: "Went with someone else" }, { reason: null, automatic: false, by: "Pat", at })!;
  assert.deepEqual([hand.label, hand.text, hand.who], ["Lost", "Lost: Went with someone else.", "Set by Pat"]);
  assert.equal(statusReason({ stage: "nurture", lost_reason: null }, { reason: "call back in spring", automatic: false, by: "Pat", at })!.text, "Nurture: call back in spring.");
  assert.match(statusReason({ stage: "nurture", lost_reason: null }, null)!.text, /no reason was recorded/);
  assert.equal(statusReason({ stage: "lead", lost_reason: null }, null, { reason: "was disqualified before", at })!.label, "Needs review");
  assert.equal(statusReason({ stage: "lead", lost_reason: null }, null), null);
});

test("moving to Lost or Nurture by hand needs a reason", () => {
  for (const to of ["lost", "nurture"] as const) {
    assert.ok(handMoveProblem({ stage: "lead", lost_reason: null }, to, ""));
    assert.equal(handMoveProblem({ stage: "lead", lost_reason: null }, to, "no budget this year"), null);
  }
  assert.ok(handMoveProblem({ stage: "lost", lost_reason: "Disqualified: x" }, "lead", ""), "a disqualified one is undone, not moved");
});

const world = () => ({
  organizations: [{ id: "o", name: "Acme", type: "prospect", status: "active", is_demo: false }],
  opportunities: [{ id: "d", org_id: "o", stage: "call_booked", lost_reason: null as string | null }],
  opportunity_stage_history: [], contacts: [], assessments: [], email_stops: [], call_bookings: [], meetings: [], proposals: [],
  leads: [{ id: "l", org_id: "o", opportunity_id: "d", email: "pat@example.com", business_role: "owner", sorted_at: "2026-12-01T00:00:00Z", requalified_at: null as string | null, review_reason: null, reviewed_at: null, quiet: false }],
});

test("Undo: back to the stage before, follow-up starts again, and both moves are on record", async () => {
  const { db, tables } = testDb(world());
  await disqualify(db, { opportunityId: "d" }, "company name was not a business name", null, "role");
  assert.equal(tables.opportunities[0].stage, "lost");
  assert.deepEqual([tables.opportunity_stage_history[0].automatic, tables.opportunity_stage_history[0].reason], [true, "company name was not a business name"]);
  assert.equal(tables.email_stops.length, 1);
  assert.deepEqual(await requalify(db, "d", "staff"), { stage: "call_booked" });
  assert.equal(tables.opportunities[0].stage, "call_booked");
  assert.equal(tables.email_stops.length, 0);
  assert.ok(tables.leads[0].requalified_at);
  assert.equal(tables.opportunity_stage_history.at(-1)!.automatic, false);
});

test("no proposal for a business that is Lost", async () => {
  const w = world();
  w.opportunities[0].stage = "lost";
  const { db } = testDb(w);
  assert.equal((await getDealProposalState(db, "d"))!.lost, true);
  await assert.rejects(createProposalFromDeal(db, "d", "me"), /Lost or disqualified/);
});

const at = (b: Partial<NextStepInput>): NextStepInput => ({ orgId: "o", step: 1, place: "open", automatic: false, call: null, callHeld: false, waiting: false, proposal: null, assessmentReady: false, paymentLate: false, packageId: null, ...b });

test("what to do next follows the step, and never offers what does not apply", () => {
  const button = (b: Partial<NextStepInput>) => nextStep(at(b)).button;
  assert.equal(button({}), null, "calling them is the next step, and that button is always there");
  assert.deepEqual(button({ step: 3, call: { meetingId: "m", at: "x" } }), { kind: "link", label: "Open the call", href: "/meetings/m" });
  assert.deepEqual(button({ step: 3, callHeld: true, assessmentReady: true }), { kind: "proposal" });
  assert.deepEqual(button({ step: 4, proposal: { id: "p", status: "sent", viewed: true } }), { kind: "link", label: "Open the proposal", href: "/proposals/p" });
  assert.match(nextStep(at({ step: 4, proposal: { id: "p", status: "sent", viewed: true } })).line, /opened the proposal/);
  assert.match(nextStep(at({ step: 4, proposal: { id: "p", status: "sent", viewed: false } })).line, /haven't opened/);
  assert.deepEqual(button({ place: "not_a_fit", automatic: true, assessmentReady: true }), { kind: "restore" });
  assert.equal(button({ place: "lost", step: 3, callHeld: true, assessmentReady: true }), null);
  assert.deepEqual(button({ place: "review" }), { kind: "review" });
  assert.equal(button({ waiting: true })?.kind, "link");
  assert.deepEqual(button({ step: 7, paymentLate: true }), { kind: "link", label: "See the payments", href: "#payments" });
  for (const step of [null, 1, 2, 3, 4, 5, 6, 7] as const) for (const place of ["open", "nurture", "lost", "not_a_fit", "review", "inactive"] as const) assert.ok(nextStep(at({ step, place })).line, `${step} ${place}`);
});

test("the newest live record speaks for a business, then Nurture, then Lost", () => {
  const r = (stage: string, day: string) => ({ stage, created_at: day });
  assert.equal(mainRecord([r("lost", "2026-12-20"), r("lead", "2026-12-01"), r("nurture", "2026-12-25")])!.stage, "lead");
  assert.equal(mainRecord([r("lost", "2026-12-20"), r("nurture", "2026-12-01")])!.stage, "nurture");
  assert.equal(mainRecord([]), null);
});

/** Words a person reads: text between tags, and strings with a space or a capital in them. */
function shownWords(source: string): string[] {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|[^:])\/\/.*$/gm, "$1").replace(/^import[\s\S]*?from\s+["'][^"']+["'];?$/gm, " ");
  const strings = [...code.matchAll(/"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g)].map((m) => (m[1] ?? m[2] ?? m[3]).replace(/\$\{[^}]*\}/g, "…")).filter((s) => /\s/.test(s.trim()) || /^[A-Z]/.test(s));
  const text = [...code.matchAll(/>([^<>{}=;]+)</g)].map((m) => m[1]);
  return [...strings, ...text];
}

test("no staff screen, button, email or message says deal or opportunity", () => {
  const skip = [/\/\(marketing\)\//, /\/modules\/marketing\//, /\.test\.tsx?$/, /\/assessments\//, /\/tracking\//, /\/shared\/testDb/];
  const found: string[] = [];
  for (const root of ["src/app/(app)", "src/app/api", "src/modules", "src/shared"]) {
    assert.ok(existsSync(root));
    for (const f of readdirSync(root, { recursive: true, withFileTypes: true })) {
      const path = join(f.parentPath, f.name);
      if (!f.isFile() || !/\.tsx?$/.test(f.name) || skip.some((s) => s.test(path))) continue;
      for (const s of shownWords(readFileSync(path, "utf8"))) {
        if (!/\b(deals?|opportunit(y|ies))\b/i.test(s)) continue;
        if (/^[\w\s,.:*()!-]*\b(opportunities|opportunity)\b[\w\s,.:*()!-]*$/.test(s) && /_id|\bid,|, ?name|:opportunities|from /.test(s)) continue; // a column list
        found.push(`${path}: ${s.trim().slice(0, 100)}`);
      }
    }
  }
  assert.deepEqual(found, []);
});
