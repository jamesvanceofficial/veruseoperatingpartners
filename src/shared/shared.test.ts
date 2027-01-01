import assert from "node:assert/strict";
import { test } from "node:test";
import { formatDate, formatDateTime, fromDatetimeLocalValue, toDatetimeLocalValue } from "./format";
import { activeKey, NAV_REGISTRY, navFor, NUMBERED_GROUPS } from "./nav";
import { ownerToday, setOwnerZone, zoneName } from "./ownerTime";
import { isBrokenRecordPath, isPublicPath } from "./publicPaths";
import { sortRows } from "./ui/tableSort";
import { amount, day, firstProblem, safeNext, text } from "./validate";
import { dayBounds } from "../modules/dashboard/data";
import { hasBusinessProfile } from "../modules/assessments/profileData";

const NOW = new Date("2026-12-24T18:30:00Z");

test("times: shown in the owner's zone, in plain words", () => {
  assert.equal(formatDateTime("2026-12-24T07:01:00Z", NOW), "Today 2:01 AM");
  assert.match(formatDateTime("2026-12-24T04:59:00Z", NOW), /^Yesterday 11:59/);
  assert.equal(formatDate("2026-12-22", NOW), "Dec 22");
  assert.equal(formatDate("2027-03-20", NOW), "Mar 20, 2027");
  assert.equal(zoneName("America/New_York"), "Eastern");
});

test("times: a plain date never slips to the day before", () => {
  assert.equal(formatDate("2026-12-01", NOW), "Dec 1");
});

test("times: today is the owner's day, not the server's", () => {
  assert.equal(ownerToday(new Date("2026-12-25T01:30:00Z")), "2026-12-24");
});

test("times: a meeting time typed in the form comes back unchanged, winter and summer", () => {
  assert.equal(new Date(fromDatetimeLocalValue("2027-01-15T14:00")).toISOString(), "2027-01-15T19:00:00.000Z");
  for (const v of ["2027-01-15T14:00", "2027-07-15T09:30"]) assert.equal(toDatetimeLocalValue(fromDatetimeLocalValue(v)), v);
});

test("times: a zone that isn't real is ignored", () => {
  setOwnerZone("Not/AZone");
  assert.equal(ownerToday(new Date("2026-12-25T01:30:00Z")), "2026-12-24");
});

test("dashboard: a day runs midnight to midnight in the owner's zone, clock changes included", () => {
  assert.deepEqual(dayBounds("2026-12-24", "America/New_York"), { from: "2026-12-24T05:00:00.000Z", to: "2026-12-25T05:00:00.000Z" });
  assert.deepEqual(dayBounds("2027-03-14", "America/New_York"), { from: "2027-03-14T05:00:00.000Z", to: "2027-03-15T04:00:00.000Z" });
});

test("forms: bad input is refused in a plain sentence", () => {
  const rules = { name: text("Name"), price: amount("Price"), chance: amount("Chance", { max: 100 }), seats: amount("Seats", { whole: true }), due: day("Due date") };
  assert.equal(firstProblem({ name: "  " }, rules), "Name can't be blank.");
  assert.equal(firstProblem({ price: "abc" }, rules), "Price has to be a number.");
  assert.equal(firstProblem({ price: -1 }, rules), "Price can't be negative.");
  assert.equal(firstProblem({ chance: 250 }, rules), "Chance can't be more than 100.");
  assert.equal(firstProblem({ seats: 1.5 }, rules), "Seats has to be a whole number.");
  assert.equal(firstProblem({ due: "2026-02-31" }, rules), "Due date isn't a real date.");
  assert.equal(firstProblem({ name: "Co", price: "", due: null }, rules), null);
});

test("login: the return address stays on this site", () => {
  for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "/login?next=/x", "", null]) assert.equal(safeNext(bad), "/dashboard");
  assert.equal(safeNext("/tasks?mine=1"), "/tasks?mine=1");
});

test("access: the public list covers a path and what's under it, not what merely starts the same", () => {
  for (const p of ["/", "/scan", "/proposal/abc", "/assessment/abc", "/book", "/icon"]) assert.ok(isPublicPath(p), p);
  for (const p of ["/proposals", "/proposals/abc", "/dashboard", "/business-assessments", "/marketing", "/settings"]) assert.ok(!isPublicPath(p), p);
});

test("access: an impossible record id is not found", () => {
  assert.ok(isBrokenRecordPath("/projects/abc"));
  assert.ok(isBrokenRecordPath("/organizations/abc/tasks"));
  for (const p of ["/projects", "/projects/new", "/subscriptions/stripe", "/projects/00000000-0000-4000-8000-000000000000"]) assert.ok(!isBrokenRecordPath(p), p);
});

test("menu: a client gets four entries, a login with no access gets none; staff get the five steps in order", () => {
  for (const role of ["client_owner", "client_user"]) assert.deepEqual(navFor(role).map((e) => e.label), ["Home", "Projects", "Meetings", "Support"]);
  assert.deepEqual(navFor(null), []);
  assert.deepEqual(navFor("verus_admin"), NAV_REGISTRY);
  assert.deepEqual(NAV_REGISTRY.filter((e) => !navFor("verus_staff").includes(e)).map((e) => e.key), ["finance", "finance-clients", "finance-costs", "assistant", "integrations"]);
  const groups = new Map<string, string[]>();
  for (const e of NAV_REGISTRY) groups.set(e.group, [...(groups.get(e.group) ?? []), e.label]);
  assert.deepEqual([...groups], [
    ["", ["Dashboard"]],
    ["Marketing", ["Overview", "Ads", "Outreach", "Follow-ups", "Funnels", "Traffic"]],
    ["Acquisitions", ["Pipeline", "Conversations", "Assessments", "Proposals", "Calls"]],
    ["Delivery", ["Builds", "Projects", "Tasks"]],
    ["Clients", ["All clients", "Billing", "Support"]],
    ["Finance", ["Overview", "Income by client", "Costs"]],
    ["Setup", ["Settings", "Assistant", "Integrations"]],
  ]);
  assert.deepEqual([...groups.keys()].slice(1, 6), [...NUMBERED_GROUPS]);
});

test("menu: the longest match is the one marked", () => {
  assert.equal(activeKey(NAV_REGISTRY, "/marketing/outreach/1"), "marketing-outreach");
  assert.equal(activeKey(NAV_REGISTRY, "/marketing"), "marketing");
  assert.equal(activeKey(NAV_REGISTRY, "/projects/1/edit"), "projects");
  assert.equal(activeKey(NAV_REGISTRY, "/organizations/1"), "pipeline", "a business page belongs to the pipeline");
  assert.equal(activeKey(NAV_REGISTRY, "/nowhere"), null);
});

test("tables: blanks go last both ways, numbers sort as numbers", () => {
  const rows = [10, null, 9, 100].map((v) => ({ sort: [v] }));
  assert.deepEqual(sortRows(rows, 0, "asc").map((r) => r.sort[0]), [9, 10, 100, null]);
  assert.deepEqual(sortRows(rows, 0, "desc").map((r) => r.sort[0]), [100, 10, 9, null]);
});

test("client report: no business-profile heading when nothing was filled in", () => {
  assert.equal(hasBusinessProfile(null, null, null), false);
});
