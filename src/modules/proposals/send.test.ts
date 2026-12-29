// Stage 59: sending a proposal, Active Client on acceptance, the Attention rule, and internal tasks.
import assert from "node:assert/strict";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { getClientMeeting, getClientProject, listClientProjects } from "../clientPortal/data";
import { clientsWithoutStripe } from "../stripe/data";
import { createTask, updateTask, type TaskInput } from "../tasks/data";
import { finishAnswer, queueProposalReminders, reminderStillApplies } from "./afterAnswer";
import { markProposalSent, ProposalError, recordProposalAcceptance, recordProposalDecline, returnProposalToDraft } from "./data";
import { getLastSend, sendProposal, suggestedRecipient } from "./send";
import type { Proposal } from "./types";

delete process.env.RESEND_API_KEY;
const DAY = 86_400_000;
const TO = { name: "Pat Example", email: " Pat@Example.com " };

const world = (over: { org?: Row; deal?: Row; proposal?: Row; lead?: Row } = {}) =>
  testDb({
    profiles: [{ id: "owner", role: "verus_admin", email: "owner@example.com" }],
    organizations: [{ id: "o", name: "ZZ Co", type: "prospect", status: "active", is_demo: false, ...over.org }],
    contacts: [
      { id: "c1", org_id: "o", full_name: "Old Contact", email: "old@example.com", is_primary: false, created_at: "2026-01-01" },
      { id: "c2", org_id: "o", full_name: "Pat Example", email: "Pat@Example.com", is_primary: true, created_at: "2026-02-01" },
    ],
    opportunities: [{ id: "d", org_id: "o", stage: "call_held", lost_reason: null, ...over.deal }],
    leads: [{ id: "l", org_id: "o", opportunity_id: "d", review_reason: null, reviewed_at: null, ...over.lead }],
    proposals: [{ id: "p", org_id: "o", opportunity_id: "d", status: "draft", company_name: "ZZ Co", build_price: 9500, build_tier: null, client_name: null, client_email: null, sent_at: null, share_token: null, share_token_revoked_at: null, share_token_expires_at: null, stop_token: "stop", kickoff_task_id: null, answered_done_at: null, ...over.proposal }],
  });
const proposal = (tables: Record<string, Row[]>) => tables.proposals[0] as unknown as Proposal;

test("send: one email to the person shown, a link, marked sent, deal moved, logged on the timeline", async () => {
  const { db, tables } = world();
  await sendProposal(db, "p", TO, null, "staff");
  const p = proposal(tables);
  assert.deepEqual([p.status, p.client_email, p.client_name], ["sent", "pat@example.com", "Pat Example"]);
  assert.ok(p.sent_at && p.share_token);
  assert.equal(tables.opportunities[0].stage, "proposal_sent");
  assert.deepEqual(tables.automated_emails.map((e) => [e.kind, e.recipient, e.dedupe_key]), [["proposal_sent", "pat@example.com", `proposal_sent:p:${Date.parse(p.sent_at!)}`]]);
  assert.match((tables.automated_emails[0].payload as { text: string }).text, new RegExp(`/proposal/${p.share_token}`));
  assert.doesNotMatch(JSON.stringify(tables.automated_emails[0].payload), /9,?500/, "no price in the email");
  assert.deepEqual(tables.communication_log.map((l) => [l.org_id, l.opportunity_id, l.recipient]), [["o", "d", "pat@example.com"]]);
});

test("send: a double click sends once, and a link that works is kept", async () => {
  const { db, tables } = world({ proposal: { share_token: "keep-me" } });
  const both = await Promise.allSettled([sendProposal(db, "p", TO, null, "staff"), sendProposal(db, "p", TO, null, "staff")]);
  assert.deepEqual(both.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.equal(tables.automated_emails.length, 1);
  assert.equal(proposal(tables).share_token, "keep-me");
});

test("send: again only from a page that shows the last sending; the new one replaces the old", async () => {
  const { db, tables } = world();
  await sendProposal(db, "p", { name: "", email: "typo@example.com" }, null, "staff");
  const first = tables.automated_emails[0].dedupe_key as string;
  await assert.rejects(sendProposal(db, "p", TO, null, "staff"), ProposalError);
  tables.proposals[0].sent_at = new Date(Date.now() - DAY).toISOString();
  await new Promise((done) => setTimeout(done, 5)); // two sendings never share a millisecond
  await sendProposal(db, "p", TO, proposal(tables).sent_at, "staff");
  assert.deepEqual(tables.automated_emails.map((e) => e.recipient), ["typo@example.com", "pat@example.com"]);
  assert.equal(await reminderStillApplies(db, first), false, "the first one is never retried");
  assert.equal(await reminderStillApplies(db, tables.automated_emails[1].dedupe_key as string), true);
});

test("send: nothing without a real address, and nothing changes", async () => {
  const { db, tables } = world();
  await assert.rejects(sendProposal(db, "p", { name: "Pat", email: "  " }, null, "staff"), /no contact email/i);
  await assert.rejects(sendProposal(db, "p", { name: "Pat", email: "pat at example" }, null, "staff"), ProposalError);
  assert.deepEqual([proposal(tables).status, tables.automated_emails, tables.opportunities[0].stage], ["draft", undefined, "call_held"]);
});

test("send: refused for a disqualified deal, a lead waiting for review, no price, or an answered proposal", async () => {
  for (const over of [
    { deal: { stage: "lost", lost_reason: "Disqualified: spam" } },
    { lead: { review_reason: "Used before." } },
    { proposal: { build_price: null } },
    { proposal: { status: "accepted" } },
    { proposal: { status: "declined" } },
  ]) {
    const { db, tables } = world(over);
    await assert.rejects(sendProposal(db, "p", TO, null, "staff"), ProposalError, JSON.stringify(over));
    assert.equal(tables.automated_emails, undefined);
  }
});

test("send: the form starts with the primary contact, then whoever it last went to; empty when nobody has an address", async () => {
  const { db, tables } = world({ proposal: { client_name: "Form Person", client_email: "form@example.com" } });
  assert.deepEqual(await suggestedRecipient(db, proposal(tables)), { name: "Pat Example", email: "pat@example.com" });
  tables.proposals[0].status = "sent";
  assert.deepEqual(await suggestedRecipient(db, proposal(tables)), { name: "Form Person", email: "form@example.com" });
  const none = world();
  none.tables.contacts = [{ id: "c", org_id: "o", full_name: "Pat", email: null, is_primary: true }];
  assert.equal((await suggestedRecipient(none.db, proposal(none.tables))).email, "");
});

test("mark as sent: no email, no recipient change", async () => {
  const { db, tables } = world();
  await markProposalSent(db, "p", "staff");
  assert.deepEqual([proposal(tables).status, proposal(tables).client_email, tables.automated_emails], ["sent", null, undefined]);
  assert.equal(await getLastSend(db, proposal(tables)), null);
  assert.equal(tables.opportunities[0].stage, "proposal_sent");
});

test("reminders go to the person it was sent to", async () => {
  const { db, tables } = world();
  await sendProposal(db, "p", { name: "Lee", email: "lee@example.com" }, null, "staff");
  const at = Date.parse(proposal(tables).sent_at!);
  const s = { proposal_reminders_enabled: true, proposal_first_days: 3, proposal_second_days: 7, proposal_alert_days: 10 } as never;
  await queueProposalReminders(db, s, at + 3 * DAY);
  await queueProposalReminders(db, s, at + 7 * DAY);
  assert.deepEqual(tables.automated_emails.slice(1).map((e) => [e.kind, e.recipient]), [["proposal_reminder_1", "lee@example.com"], ["proposal_reminder_2", "lee@example.com"]]);
});

async function accept(over: Parameters<typeof world>[0] = {}) {
  const w = world(over);
  await sendProposal(w.db, "p", TO, null, "staff");
  await recordProposalAcceptance(w.db, "p", { signedName: "Pat Example", signedTitle: "" });
  await finishAnswer(w.db, "p");
  return w;
}

test("acceptance makes the company an Active Client, and later events leave it so", async () => {
  const { db, tables } = await accept();
  assert.equal(tables.organizations[0].type, "active_client");
  await returnProposalToDraft(db, "p");
  await recordProposalDecline(db, "p", "changed my mind", true);
  await finishAnswer(db, "p");
  assert.equal(tables.organizations[0].type, "active_client");
});

test("acceptance never changes a demo company, and declining changes nobody", async () => {
  assert.equal((await accept({ org: { is_demo: true } })).tables.organizations[0].type, "prospect");
  const { db, tables } = world();
  await sendProposal(db, "p", TO, null, "staff");
  await recordProposalDecline(db, "p", null);
  await finishAnswer(db, "p");
  assert.equal(tables.organizations[0].type, "prospect");
});

test("Attention: Active Clients with no live Stripe subscription, until one is linked", () => {
  const org = (id: string, over = {}) => ({ id, name: id, type: "active_client", is_demo: false, ...over });
  const orgs = [org("new"), org("billed"), org("ended"), org("demo", { is_demo: true }), org("prospect", { type: "prospect" })];
  const subs = [{ org_id: "billed", status: "active" }, { org_id: "ended", status: "canceled" }, { org_id: null, status: "active" }];
  assert.deepEqual(clientsWithoutStripe(orgs, subs).map((o) => o.id), ["new", "ended"]);
  assert.deepEqual(clientsWithoutStripe(orgs, [...subs, { org_id: "new", status: "active" }]).map((o) => o.id), ["ended"]);
});

const TASK: TaskInput = { title: "T", description: null, projectId: "pr", orgId: "o", assignee: null, priority: "medium", status: "open", dueDate: null, notes: null };

test("internal tasks: the kickoff task is one, a new task isn't, and staff can change it", async () => {
  const { db, tables } = await accept();
  assert.deepEqual(tables.tasks.map((t) => [t.title, t.internal]), [["Schedule kickoff", true]]);
  const id = await createTask(db, TASK);
  const saved = () => tables.tasks.find((t) => t.id === id)!.internal;
  assert.equal(saved(), false);
  await updateTask(db, id, { ...TASK, internal: true });
  assert.equal(saved(), true);
  await updateTask(db, id, { ...TASK, title: "Renamed" });
  assert.equal(saved(), true, "a change that doesn't mention it leaves it alone");
  await updateTask(db, id, { ...TASK, internal: false });
  assert.equal(saved(), false);
});

test("internal tasks: no client screen shows or counts one, nor the action item it came from", async () => {
  const task = (id: string, internal: boolean) => ({ id, org_id: "o", project_id: "pr", title: id, status: "open", internal });
  const { db } = testDb({
    projects: [{ id: "pr", org_id: "o", name: "Build", status: "in_progress" }],
    tasks: [task("shown", false), task("hidden", true)],
  });
  assert.deepEqual((await listClientProjects(db, "o")).map((p) => p.total), [1]);
  assert.deepEqual((await getClientProject(db, "o", "pr"))!.tasks.map((t) => t.id), ["shown"]);

  const item = (id: string, t: Row | null) => ({ id, description: id, status: "open", due_date: null, task: t });
  const meetings = [{ id: "m", org_id: "o", opportunity_id: null, meeting_type: "build_kickoff", title: "Kickoff", action_items: [item("a", null), item("b", { internal: false }), item("c", { internal: true })] }];
  assert.deepEqual((await getClientMeeting(testDb({ meetings }).db, "o", "m"))!.action_items.map((a) => a.id), ["a", "b"]);
});
