// Stage 77 against the same empty, throwaway database as flows.db.test.ts, which runs this: prospects with a phone number,
// an email or both, duplicates, do not call, and everything that can come of a call to somebody on a list.
import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getOpenSlots } from "@/modules/automation/booking";
import { getAutomationSettings } from "@/modules/automation/settings";
import { callStep } from "@/modules/calls/calls";
import { callProspect, getColdScript, recordColdOutcome, saveColdSheet } from "@/modules/callScript/cold";
import { listNeeds } from "@/modules/dashboard/needs";
import { getBusiness } from "@/modules/opportunities/pipeline";
import { listEvents } from "@/modules/organizations/timeline";
import { enroll, previewEnroll } from "@/modules/outreach/campaigns";
import { getProspectPage, listProspects } from "@/modules/outreach/data";
import { addPeople } from "@/modules/outreach/importer";
import { exportRows, getList, listCalls, listPeople } from "@/modules/outreach/lists";
import { listResults } from "@/modules/outreach/results";
import { toProspect } from "@/modules/outreach/rules";
import { getProspect } from "@/modules/outreach/state";

const mail = (n: string) => `zz77-${n}@example.com`;
const num = (n: number) => `(305) 555-${String(7700 + n)}`;
const clean = (n: number) => `+1305555${7700 + n}`;

export async function callFlows(t: TestContext, db: SupabaseClient, mails: { to: string; subject: string }[], staff: string, twilio: typeof fetch): Promise<void> {
  const need = <T,>({ data, error }: { data: unknown; error: unknown }): T => (assert.equal(error, null), data as T);
  const before = mails.length;
  const add = (people: Parameters<typeof toProspect>[0][], listName = "ZZ Callers") => addPeople(db, people.map(toProspect), { source: "person", listName, by: staff }, async () => "yes");
  const byPhone = async (n: number) => need<{ id: string; email: string | null; phone: string; first_name: string | null }[]>(await db.from("outreach_prospects").select("id, email, phone, first_name").eq("phone", clean(n)).is("merged_into", null).order("created_at"));
  const counts = async (id: string) => { const l = (await getList(db, id))!; return [l.people, l.can_email, l.can_call, l.both_ways, l.blocked]; };
  const outcome = (id: string, list: string, body: Record<string, unknown>, now?: Date) => recordColdOutcome(db, id, list, staff, body, now);
  let list = "";
  let campaign = "";

  await t.test("phone only, email only and both come in; neither is refused; the list counts each way", async () => {
    const r = await add([{ first_name: "Phone", phone: num(1), company: "ZZ Roofing One", industry: "Roofing" }, { first_name: "Mail", email: mail("mail") }, { first_name: "Both", phone: "305.555.7702", email: mail("both") }, { first_name: "Neither" }, { phone: "12" }]);
    list = r.listId!;
    assert.deepEqual([r.kept, r.known, r.removed], [3, 0, { no_contact: 1, phone_short: 1 }]);
    assert.equal(r.rowIds.filter(Boolean).length, 3);
    assert.deepEqual(await counts(list), [3, 2, 2, 1, 0]);
    const seen = async (show: string) => (await listPeople(db, list, { show })).rows.map((p) => p.first_name).sort();
    assert.deepEqual(await Promise.all(["email", "phone", "phone_only", "email_only"].map(seen)), [["Both", "Mail"], ["Both", "Phone"], ["Phone"], ["Mail"]]);
    for (const q of ["3055557701", "(305) 555-7701", "305-555-7701", "7701"]) assert.equal((await listPeople(db, list, { q })).total, 1, q);
    assert.equal((await listProspects(db, { q: num(1), list: "", tag: "", campaign: "", state: "", page: 1 }, [])).total, 1);
    assert.ok(exportRows((await listPeople(db, list, {})).rows).some((row) => row.includes("(305) 555-7701")));
    need(await db.from("outreach_lists").update({ built_for: "Missed calls" }).eq("id", list).select());
  });

  await t.test("duplicates: by phone, by email, and two people who share a number, with Merge", async () => {
    const again = await add([{ phone: "+1 305 555 7701", last_name: "Example", first_name: "Other", email: mail("found") }], "ZZ Second");
    assert.deepEqual([again.kept, again.known], [0, 1]);
    const [p] = await byPhone(1);
    const now = (await getProspect(db, { id: p.id }))!;
    assert.deepEqual([now.first_name, now.last_name, now.email, now.company], ["Phone", "Example", mail("found"), "ZZ Roofing One"], "filled in, nothing replaced");
    await add([{ email: mail("found"), company: "", phone: "" }], "ZZ Second");
    assert.deepEqual([(await getProspect(db, { id: p.id }))!.company, (await getProspect(db, { id: p.id }))!.phone], ["ZZ Roofing One", clean(1)], "an empty field never wins");
    need(await db.from("outreach_prospects").update({ email: null }).eq("id", p.id).select());
    need(await db.from("outreach_lists").delete().eq("name", "ZZ Second").select());

    await add([{ email: mail("a"), first_name: "Anna" }, { phone: num(3), first_name: "Bert", why_fit: "Busy" }], "ZZ Pair");
    const pair = await add([{ email: mail("a"), phone: num(3) }], "ZZ Pair");
    assert.deepEqual([pair.kept, pair.known], [0, 1]);
    const anna = (await getProspect(db, { email: mail("a") }))!;
    const page = (await getProspectPage(db, anna.id))!;
    assert.equal(page.sharesPhone?.first_name, "Bert", "Phone number also belongs to Bert");
    const bert = page.sharesPhone!;
    assert.equal(need(await db.rpc("fn_prospect_merge", { p_keep: anna.id, p_other: bert.id })), true);
    const one = (await getProspectPage(db, anna.id))!;
    assert.deepEqual([one.prospect.first_name, one.prospect.why_fit, one.prospect.phone, one.sharesPhone], ["Anna", "Busy", clean(3), null]);
    assert.equal((await getProspect(db, { id: bert.id }))!.id, anna.id, "an old link still finds them");
    assert.equal((await getList(db, pair.listId!))!.people, 1);
    assert.equal(need(await db.rpc("fn_prospect_merge", { p_keep: anna.id, p_other: bert.id })), false, "once");
  });

  await t.test("a mixed list and an email campaign: who is emailed, who is skipped, and nothing is sent", async () => {
    campaign = need<{ id: string }>(await db.from("outreach_campaigns").insert({ name: "ZZ 77", slug: "zz77" }).select("id").single()).id;
    assert.deepEqual(await previewEnroll(db, campaign, { listId: list }), { emailed: 2, phoneOnly: 1, others: 0 });
    assert.equal(need<unknown[]>(await db.from("outreach_enrollments").select("id").eq("campaign_id", campaign)).length, 0, "looking changes nothing");
    const r = await enroll(db, campaign, { listId: list });
    assert.deepEqual([r.added, Object.values(r.left)], [2, [1]]);
    assert.deepEqual(await previewEnroll(db, campaign, { listId: list }), { emailed: 0, phoneOnly: 1, others: 2 });
    assert.equal(mails.length, before);
  });

  await t.test("the Call list and its script; no text without Twilio and their own agreement", async () => {
    const people = await listCalls(db, list, {});
    assert.deepEqual([people.total, people.rows.map((p) => p.first_name)], [2, ["Phone", "Both"]], "in order");
    const s = (await getColdScript(db, people.rows[0].id, list))!;
    assert.equal(s.script.steps[0].lines[0].say, "Hi Phone, this is James Vance with VERUS Operating Partners. I work with roofing owners on missed calls. Did I catch you at a bad time?");
    assert.ok(s.textOff && !s.stopped);
    // With Twilio ready, it is their agreement that is missing.
    const was = need<Record<string, unknown>>(await db.from("assistant_settings").select("text_on, text_approved_at").eq("id", 1).single());
    need(await db.from("assistant_settings").update({ text_on: true, text_approved_at: new Date().toISOString() }).eq("id", 1).select());
    assert.equal((await getColdScript(db, people.rows[0].id, list))!.textOff, "They never agreed to texts.");
    need(await db.from("assistant_settings").update(was).eq("id", 1).select());
    await saveColdSheet(db, people.rows[0].id, { hurts: "Calls go to voicemail", number: "", wants: "Evenings", deciders: "" });
    assert.equal((await getColdScript(db, people.rows[0].id, list))!.sheet.hurts, "Calls go to voicemail");
  });

  await t.test("through Twilio: James's phone first, and the outcome goes on that call", async () => {
    const [p] = await byPhone(2);
    need(await db.from("calls").update({ status: "completed" }).in("status", ["starting", "ringing", "in_progress"]).select());
    const call = await callProspect(db, p.id, list, staff, twilio);
    assert.match(await callStep(db, call.id, "owner", {}), /Press any key to call Both/);
    assert.match(await callStep(db, call.id, "connect", { Digits: "1" }), /\+13055557702/);
    await callStep(db, call.id, "status", { CallStatus: "completed" });
    const r = await outcome(p.id, list, { outcome: "no_answer" });
    assert.match(r.message, /try 1/);
    const rows = need<{ id: string; outcome: string; list_id: string }[]>(await db.from("calls").select("id, outcome, list_id").eq("prospect_id", p.id));
    assert.deepEqual(rows, [{ id: call.id, outcome: "no_answer", list_id: list }]);
    assert.match((await outcome(p.id, list, { outcome: "no_answer" })).message, /try 2/);
    assert.equal((await listCalls(db, list, { show: "no_answer" })).rows[0].tries, 2);
  });

  await t.test("call back: under Do next when the time comes, with their number", async () => {
    const [p] = await byPhone(2);
    await assert.rejects(outcome(p.id, list, { outcome: "call_back", at: "2020-01-01T10:00:00Z" }), /still to come/);
    await outcome(p.id, list, { outcome: "call_back", at: new Date(Date.now() + 3_600_000).toISOString() });
    const mine = async () => { const all = []; for (let page = 1; ; page++) { const r = await listNeeds(db, page); all.push(...r.rows); if (page * 50 >= r.total) return all.find((n) => n.href?.includes(p.id)); } };
    assert.equal(await mine(), undefined, "not yet");
    need(await db.from("calls").update({ call_back_at: new Date(Date.now() - 1000).toISOString() }).eq("prospect_id", p.id).eq("outcome", "call_back").select());
    assert.deepEqual([(await mine())!.line, (await mine())!.button], ["Call Both back.", "Call (305) 555-7702"]);
  });

  await t.test("walkthrough booked without an email: a lead at Call booked from the list by name, and no email to anyone but James", async () => {
    const [p] = await byPhone(1);
    const slots = (await outcome(p.id, list, { slots: true })).slots!;
    await assert.rejects(outcome(p.id, list, { outcome: "booked", at: slots[0], name: "Phone Example", company: "ZZ Roofing One", email: mail("both") }), /somebody else on your lists/);
    await assert.rejects(outcome(p.id, list, { outcome: "booked", at: slots[0], name: "", company: "ZZ Roofing One" }), /their name/);
    const done = await outcome(p.id, list, { outcome: "booked", at: slots[0], name: "Phone Example", company: "ZZ Roofing One", email: "" });
    assert.match(done.message, /no invite/);
    const lead = need<Record<string, unknown>>(await db.from("leads").select("*").eq("list_id", list).single());
    assert.deepEqual([lead.first_source, lead.utm_source, lead.utm_campaign, lead.origin, lead.consent_at, lead.email], ["ZZ Callers", "list", "ZZ Callers", "call", null, ""]);
    const biz = (await getBusiness(db, lead.org_id as string))!;
    assert.deepEqual([biz.stage, biz.place, biz.from_list], ["call_booked", "open", "From the list ZZ Callers, built by " + (await getList(db, list))!.builder]);
    assert.equal(need<{ hurts: string }>(await db.from("call_sheets").select("hurts").eq("org_id", lead.org_id).single()).hurts, "Calls go to voicemail", "what was written down came along");
    const events = (await listEvents(db, lead.org_id as string, false, 1)).rows;
    assert.ok(events.some((e) => e.title === "Said yes to a walkthrough on the phone") && events.some((e) => e.kind === "call"));
    await assert.rejects(outcome(p.id, list, { outcome: "no_answer" }), /a lead now/);
    const queued = need<{ audience: string; recipient: string }[]>(await db.from("automated_emails").select("audience, recipient").eq("lead_id", lead.id));
    assert.ok(queued.length && queued.every((q) => q.audience === "staff" && q.recipient));
    // The number is a lead's now, so it never comes in again as somebody new.
    assert.deepEqual((await add([{ phone: num(1), first_name: "Again" }, { phone: num(9) }], "ZZ Later")).removed, { lead: 1 });
  });

  await t.test("walkthrough booked with an email: the invite goes to it, and a second lead without one doesn't block the first", async () => {
    await add([{ phone: num(10), first_name: "Inga", company: "ZZ Ten" }, { phone: num(11), first_name: "Karl", company: "ZZ Eleven" }]);
    const [inga, karl] = [(await byPhone(10))[0], (await byPhone(11))[0]];
    const open = await getOpenSlots(db, await getAutomationSettings(db));
    const a = await outcome(inga.id, list, { outcome: "booked", at: open.at(-1), name: "Inga Ten", company: "ZZ Ten", email: mail("inga") });
    assert.match(a.message, /invite is on its way/);
    assert.ok(need<{ recipient: string }[]>(await db.from("automated_emails").select("recipient").in("id", a.emails)).some((e) => e.recipient === mail("inga")));
    assert.match((await outcome(karl.id, list, { outcome: "booked", at: open.at(-5), name: "Karl Eleven", company: "ZZ Eleven" })).message, /no invite/, "two without an email are two people");
  });

  await t.test("do not call is about the number, whatever list it comes in on; not a fit ends everything", async () => {
    const [both] = await byPhone(2);
    await outcome(both.id, list, { outcome: "do_not_call" });
    await assert.rejects(outcome(both.id, list, { outcome: "no_answer" }), /do not call/);
    await assert.rejects(callProspect(db, both.id, list, staff, twilio), /do not call/);
    assert.ok((await listCalls(db, list, {})).rows.every((p) => p.id !== both.id));
    assert.ok((await listPeople(db, list, { q: "Both" })).rows[0].can_email, "their emails are another matter");
    need(await db.from("outreach_prospects").update({ phone: null }).eq("id", both.id).select());
    const back = await add([{ phone: num(2), first_name: "Stranger" }, { phone: num(2), email: mail("dnc"), first_name: "Dana" }], "ZZ Later");
    assert.deepEqual([back.kept, back.removed], [1, { do_not_call: 1 }]);
    assert.equal((await listCalls(db, back.listId!, { q: "Dana" })).total, 0);
    assert.deepEqual(await counts(back.listId!), [2, 1, 1, 0, 0]);

    await add([{ phone: num(12), email: mail("nofit"), first_name: "Nora" }]);
    const [nora] = await byPhone(12);
    await assert.rejects(outcome(nora.id, list, { outcome: "not_a_fit", reason: " " }), /why/);
    await outcome(nora.id, list, { outcome: "not_a_fit", reason: "One-person shop" });
    const page = (await getProspectPage(db, nora.id))!;
    assert.deepEqual([page.prospect.not_a_fit_reason, page.callStop, page.calls[0].outcome, page.events.some((e) => e.kind === "not_a_fit")], ["One-person shop", "not_a_fit", "not_a_fit", true]);
    assert.ok((await listPeople(db, list, { q: "Nora" })).rows[0].blocked);
    assert.deepEqual((await add([{ phone: num(12) }, { email: mail("nofit") }], "ZZ Later")).removed, { disqualified: 2 });
  });

  await t.test("the list's results count the calls", async () => {
    const x = (await listResults(db, true)).lists.find((l) => l.id === list)!;
    // Two no answers, one call back, three booked, one do not call, one not a fit.
    assert.deepEqual([x.calls, x.reached, x.walkthroughs, x.leads], [8, 6, 3, 3]);
    assert.ok(mails.slice(before).every((m) => !/zz77/.test(m.to)), "nobody on the list was written to");
  });
}
