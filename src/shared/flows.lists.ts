// Stage 76 against the same empty, throwaway database as flows.db.test.ts, which runs this: lists, and an AI that builds them
// through the API, the MCP tools and the post address.
import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listNeeds } from "@/modules/dashboard/needs";
import { callOperation, operationsFor } from "@/modules/integrations/ai/call";
import { changeAiConnection, createAiConnection, getAiConnection, listAiCalls, makeKey } from "@/modules/integrations/ai/connections";
import type { AddedAnswer } from "@/modules/integrations/ai/operations";
import { takePost } from "@/modules/integrations/ai/post";
import { checkApiKey, listApiKeys, type ApiCaller } from "@/modules/integrations/apiKeys";
import { handleMcp } from "@/modules/integrations/mcpServer";
import { matchRoute } from "@/modules/integrations/operations";
import { getReport } from "@/modules/marketingOps/data";
import { buildCatalog, tally } from "@/modules/marketingOps/attribution";
import { listRows } from "@/modules/marketingOps/rows";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { getBusiness } from "@/modules/opportunities/pipeline";
import { listEvents } from "@/modules/organizations/timeline";
import { enroll } from "@/modules/outreach/campaigns";
import { getProspectPage } from "@/modules/outreach/data";
import { exportRows, getList, listOutreachLists, listPeople, markReviewed, mergeLists, removeFromList, summarize } from "@/modules/outreach/lists";
import { listResults } from "@/modules/outreach/results";
import { getProspect, markReplied, readRef, unsubscribeProspect } from "@/modules/outreach/state";
import { PER_PAGE } from "./paging";
import { takeLead } from "@/modules/qualify/intake";

type Mail = { to: string; subject: string };
const email = (n: number | string) => `zz76-${n}@example.com`;

export async function listFlows(t: TestContext, db: SupabaseClient, mails: Mail[]): Promise<void> {
  const need = <T,>({ data, error }: { data: unknown; error: unknown }): T => (assert.equal(error, null), data as T);
  const total = async (table: string) => {
    const { count, error } = await db.from(table).select("*", { count: "exact", head: true });
    assert.equal(error, null);
    return count ?? 0;
  };
  for (const table of ["ai_connections", "outreach_lists", "outreach_prospects"]) need(await db.from(table).delete().not("id", "is", null).select("id"));
  const sentBefore = mails.length;
  const quiet = async () => assert.deepEqual([mails.length - sentBefore, await total("outreach_messages"), await total("outreach_enrollments")], [0, 0, 0], "nothing was sent, and nobody was put in a campaign");

  const id = await createAiConnection(db, "ZZ Muse", null as never);
  const key = await makeKey(db, { id, name: "ZZ Muse" }, null as never);
  const come = async (k = key): Promise<ApiCaller> => {
    const c = await checkApiKey(db, new Headers({ authorization: `Bearer ${k}` }));
    assert.ok(c.ok, c.ok ? "" : c.error);
    return c.caller;
  };
  const me = await come();
  /** As the API route does it. */
  const api = async <T,>(method: string, path: string, args: Record<string, unknown> = {}, who = me): Promise<T> => {
    const found = matchRoute(method, path.split("/"), operationsFor(who));
    assert.ok(found && found !== "wrong method", `${method} ${path} isn't there`);
    return (await callOperation(db, found.op, who, found.id ? { ...args, id: found.id } : args, "api")) as T;
  };
  const mcp = async (method: string, params: Record<string, unknown>, who = me) => ((await handleMcp(db, who, new Headers(), JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }))).body as { result: { isError?: boolean; content: { text: string }[]; structuredContent?: unknown; tools: { name: string }[] } }).result;
  const log = async () => (await listAiCalls(db, id, 1)).rows;

  let list = "";
  /** The list's line in Do next, on whichever page it is. */
  const waiting = async () => {
    for (let page = 1; ; page++) {
      const { rows, total: n } = await listNeeds(db, page);
      const line = rows.find((x) => x.id === `list:${list}`);
      if (line || page * PER_PAGE >= n) return line;
    }
  };
  await t.test("an AI builds a list: new, known and refused, each told apart; nothing is sent", async () => {
    need(await db.from("email_stops").insert({ email: email("stop"), reason: "asked" }).select());
    need(await db.from("outreach_prospects").insert({ email: email("old"), first_name: "Old", phone: "+13055557609", link_token: "zz76-old-link-token-padding", stop_token: "zz76-old-stop-token-padding" }).select());
    list = (await api<{ id: string }>("POST", "lists", { name: "ZZ Roofers", built_for: "roofers, Ohio" })).id;
    assert.equal(await waiting(), undefined, "an empty list is nothing to review");
    await assert.rejects(api("POST", "lists", { name: "ZZ Roofers" }), /already is a list/);
    const r = await api<AddedAnswer>("POST", `lists/${list}/people`, { people: [
      { email: email(1).toUpperCase(), company: "ZZ Roofing LLC", title: "Owner", state: "Ohio", business_type: "Roofing", phone: "(305) 555-7601", website: "https://www.zz76.example.com/", found_at: "https://x.example.com", why_fit: "Fits", yearsInBusiness: 12, other_details: { crew_size: "4" } },
      { email: email("old"), first_name: "Other", phone: "(305) 555-7608", why_fit: "Also fits" }, { email: email("stop") }, { email: "nope" }, { first_name: "No address" }, { email: email(1) }, { email: "info@example.com" },
    ] });
    assert.deepEqual([r.sent, r.added, r.already_known, r.refused], [7, 1, 1, 5]);
    assert.match(r.refused_people.find((p) => p.email === email("stop"))!.why, /do not contact/);
    assert.ok(r.refused_people.every((p) => p.why.length > 5));
    assert.equal(r.refused_people.find((p) => p.name === "No address")!.why, "No phone number or email.");
    const people = (await listPeople(db, list, {})).rows;
    const [fresh, old] = [people.find((p) => p.email === email(1))!, people.find((p) => p.email === email("old"))!];
    assert.deepEqual([fresh.title, fresh.company, fresh.was_known, fresh.extra], ["Owner", "ZZ Roofing LLC", false, { yearsInBusiness: "12", crew_size: "4" }]);
    assert.deepEqual([old.first_name, old.phone, old.why_fit, old.was_known, old.extra["Another phone number"]], ["Old", "+13055557609", "Also fits", true, "(305) 555-7608"], "nothing on file is replaced");
    assert.equal(await total("outreach_prospects"), 2, "one record each");
    const again = await api<AddedAnswer>("POST", `lists/${list}/people`, { people: [{ email: email(1) }] });
    assert.deepEqual([again.added, again.already_known, (await getList(db, list))!.people], [0, 1, 2]);
    const line = (await log()).find((c) => c.refusals.length)!;
    assert.deepEqual([line.ok, line.people, line.refusals.length], [true, 2, 5]);
    await quiet();
  });

  await t.test("Do next asks for a look until there was one, and again when people were added", async () => {
    const mine = waiting;
    assert.deepEqual([(await mine())!.line, (await mine())!.button, (await mine())!.href], ["New list from ZZ Muse: ZZ Roofers, 2 people.", "Review list", `/marketing/outreach/lists/${list}`]);
    const s = await summarize(db, list);
    assert.deepEqual([s.types, s.states, s.sample.length], [[{ name: "Roofing", n: 1 }], [{ name: "Ohio", n: 1 }], 2]);
    await markReviewed(db, list, (await getList(db, list))!.ai_added_at);
    assert.equal(await mine(), undefined);
    assert.equal((await getList(db, list))!.status, "reviewed");
    await api("POST", `lists/${list}/people`, { people: [{ email: email(2) }] });
    assert.match((await mine())!.line, /^ZZ Muse added people to the list ZZ Roofers, 3 people now/);
  });

  await t.test("it may update who it added, note, check and read its own; nobody else's", async () => {
    const people = await api<{ total: number; people: { id: string; email: string; you_can_change_them: boolean }[] }>("GET", `lists/${list}/people`, { limit: 2 });
    assert.deepEqual([people.total, people.people.length], [3, 2]);
    const all = (await api<typeof people>("GET", `lists/${list}/people`)).people;
    const [mine, old] = [all.find((p) => p.email === email(1))!, all.find((p) => p.email === email("old"))!];
    assert.deepEqual([mine.you_can_change_them, old.you_can_change_them], [true, false]);
    await api("PATCH", `people/${mine.id}`, { phone: "937-555-0101", team_size: "12", other_details: ["Trucks: 3"] });
    const now = (await getProspectPage(db, mine.id))!.prospect;
    assert.deepEqual([now.phone, now.team_size, now.employee_count, now.extra.Trucks, now.extra.crew_size, now.title], ["+19375550101", "12", 12, "3", "4", "Owner"]);
    await assert.rejects(api("PATCH", `people/${old.id}`, { phone: "9" }), /knew this person before/);
    await assert.rejects(api("PATCH", `people/${mine.id}`, { email: "x@example.com" }), /email/);
    await api("POST", `people/${old.id}/notes`, { note: "Hiring" });
    assert.ok((await getProspectPage(db, old.id))!.events.some((e) => e.kind === "note" && e.detail === "ZZ Muse: Hiring"));
    const { results } = await api<{ results: Record<string, boolean>[] }>("POST", "check", { people: [{ email: email(1) }, { business_name: "zz roofing, inc" }, { website: "http://ZZ76.example.com" }, { email: email("stop") }, { email: "stranger@example.com" }] });
    assert.deepEqual(results.map((x) => [x.person_known, x.business_known, x.do_not_contact]), [[true, results[0].business_known, false], [false, true, false], [false, true, false], [results[3].person_known, false, true], [false, false, false]]);

    const other = await createAiConnection(db, "ZZ Other AI", null as never);
    const them = await come(await makeKey(db, { id: other, name: "ZZ Other AI" }, null as never));
    for (const [m, p, a] of [["GET", `lists/${list}/people`, {}], ["POST", `lists/${list}/people`, { people: [{ email: email(9) }] }], ["PATCH", `lists/${list}`, { name: "Mine" }]] as const) await assert.rejects(api(m, p, a, them), /no list with that ID/);
    await assert.rejects(api("POST", `people/${mine.id}/notes`, { note: "x" }, them), /nobody with that ID/);
    assert.equal((await api<{ total: number }>("GET", "lists", {}, them)).total, 0);
    need(await db.from("outreach_lists").insert({ name: "ZZ By hand" }).select());
    assert.equal((await api<{ total: number }>("GET", "lists")).total, 1, "a list a person made isn't its own");
    assert.equal((await listApiKeys(db)).length, 0, "its key isn't among the ordinary ones");
  });

  await t.test("the same through MCP and the post address", async () => {
    const { tools } = await mcp("tools/list", {});
    assert.deepEqual(tools.map((x) => x.name).sort(), ["add_note", "add_people", "check_known", "create_list", "list_people", "my_lists", "my_results", "update_list", "update_person"]);
    const made = (await mcp("tools/call", { name: "create_list", arguments: { name: "ZZ From MCP" } })).structuredContent as { id: string };
    const r = (await mcp("tools/call", { name: "add_people", arguments: { id: made.id, people: [{ email: email("mcp") }, { email: email(1) }] } })).structuredContent as AddedAnswer;
    assert.deepEqual([r.added, r.already_known], [1, 1]);
    for (const name of ["send_email", "search_leads", "launch_campaign", "delete_list", "export_list", "get_marketing_figures", "create_lead"]) {
      const no = await mcp("tools/call", { name, arguments: {} });
      assert.ok(no.isError && /may only build lists/.test(no.content[0].text), name);
    }
    assert.match((await mcp("tools/call", { name: "add_warm_lead", arguments: {} })).content[0].text, /switched off/);
    assert.equal((await log()).filter((c) => !c.ok && c.way === "mcp").length, 8, "each refusal is written down");
    for (const path of ["leads", "contacts", "companies", "emails", "campaigns", "settings", "api-keys", "figures/outreach"]) for (const m of ["GET", "POST", "DELETE"]) assert.ok(typeof matchRoute(m, path.split("/"), operationsFor(me)) !== "object" || matchRoute(m, path.split("/"), operationsFor(me)) === null, `${m} ${path}`);

    const batch = await takePost(db, me, JSON.stringify({ list: "ZZ From a post", built_for: "anyone", people: [{ email: email("p1") }, { email: email("p2") }] }));
    const one = await takePost(db, me, JSON.stringify({ list: "ZZ From a post", email: email("p3"), company: "ZZ" }));
    assert.deepEqual([batch.added, one.added, one.list_id === batch.list_id], [2, 1, true]);
    await assert.rejects(takePost(db, me, "{"), /JSON/);
    await assert.rejects(takePost(db, me, JSON.stringify({ email: email("p4") })), /which list/);
    await assert.rejects(takePost(db, me, JSON.stringify({ list: "ZZ By hand", email: email("p4") })), /already is a list/, "not onto a list a person made");
    await quiet();
  });

  await t.test("500 at a time, 1,500 on one list, every one counted", async () => {
    const big = (await api<{ id: string }>("POST", "lists", { name: "ZZ Big" })).id;
    const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => ({ email: email(`b${from + i}`), state: i % 3 ? "Ohio" : "Indiana" }));
    await assert.rejects(api("POST", `lists/${big}/people`, { people: many(0, 501) }), /at most 500/);
    assert.equal((await getList(db, big))!.people, 0);
    for (const from of [0, 500, 1000]) assert.equal((await api<AddedAnswer>("POST", `lists/${big}/people`, { people: many(from, 500) })).added, 500);
    assert.equal((await getList(db, big))!.people, 1500);
    assert.equal((await api<{ total: number }>("GET", `lists/${big}/people`, { limit: 1 })).total, 1500);
    assert.deepEqual([(await listPeople(db, big, { page: 30 })).rows.length, (await listPeople(db, big, { page: 1 })).total], [50, 1500]);
    assert.equal(exportRows((await listPeople(db, big, {})).rows).length, 1501);
    assert.deepEqual((await summarize(db, big)).states.map((s) => s.n).reduce((a, b) => a + b), 1500);
    await quiet();

    const joined = await mergeLists(db, big, list);
    assert.deepEqual([joined.added, (await getList(db, list))!.people, (await getList(db, big))!.status], [1500, 1503, "archived"]);
    assert.equal((await removeFromList(db, list, (await listPeople(db, list, { q: "zz76-b1499" })).rows.map((p) => p.id))), 1);
    assert.equal((await getList(db, list))!.people, 1502);
    assert.ok(!(await listOutreachLists(db, {})).rows.some((l) => l.id === big), "the archive is out of the way");
    await assert.rejects(api("POST", `lists/${big}/people`, { people: [{ email: email(3) }] }), /archive/);
  });

  await t.test("attached to a campaign: nothing sent, nobody stopped comes back, and a running one is refused", async () => {
    const stopped = (await getProspect(db, { email: email(2) }))!;
    await unsubscribeProspect(db, stopped);
    assert.equal((await getList(db, list))!.blocked, 1);
    const campaign = need<{ id: string; name: string }>(await db.from("outreach_campaigns").insert({ name: "ZZ Campaign", slug: "zz76" }).select("id, name").single());
    need(await db.from("outreach_campaigns").update({ status: "running" }).eq("id", campaign.id).select());
    await assert.rejects(enroll(db, campaign.id, { listId: list }), /Pause it/);
    need(await db.from("outreach_campaigns").update({ status: "draft" }).eq("id", campaign.id).select());
    const r = await enroll(db, campaign.id, { listId: list });
    assert.equal(r.added, 1501);
    assert.equal(Object.values(r.left).reduce((a, b) => a + b, 0), 1);
    assert.deepEqual([await total("outreach_messages"), mails.length - sentBefore], [0, 0]);
    assert.equal((await getList(db, list))!.status, "in_campaign");
    const back = await api<AddedAnswer>("POST", `lists/${list}/people`, { people: [{ email: email(2) }] });
    assert.deepEqual([back.added, back.already_known, back.refused], [0, 0, 1]);

    // Results: two emails out, one answer, one form sent from the link.
    const two = need<{ id: string; prospect_id: string }[]>(await db.from("outreach_enrollments").select("id, prospect_id").eq("campaign_id", campaign.id).order("id").limit(2)); // limit: two are enough
    need(await db.from("outreach_messages").insert(two.map((e, i) => ({ campaign_id: campaign.id, enrollment_id: e.id, prospect_id: e.prospect_id, step: 1, subject: "S", body: "B", status: "sent", sent_at: new Date().toISOString(), delivered_at: i ? null : new Date().toISOString() }))).select());
    await markReplied(db, (await getProspect(db, { id: two[0].prospect_id }))!, "Hi", false);
    const clicker = (await getProspect(db, { id: two[1].prospect_id }))!;
    const ref = (await readRef(db, `${clicker.link_token}.1`))!;
    assert.equal(ref.listId, list);
    const came = await takeLead(db, { fullName: "Pat ZZ", companyName: "ZZ Seventy Six", email: clicker.email!, phone: "(305) 555-7699", biggestProblem: "", revenueRange: "", employeeCount: null, whatTheyWantBuilt: "", timeline: "", answers: { role: "owner", teamSize: "2-5", businessType: "construction", businessTypeOther: null, website: null } }, { origin: "contact_form", siteOrigin: "http://127.0.0.1", ref });
    await reconcileFunnel(db);
    const results = await listResults(db, true);
    const x = results.lists.find((l) => l.id === list)!;
    const direct = { people: await listPeople(db, list, { page: 1 }).then((p) => p.total), sent: need<unknown[]>(await db.from("outreach_messages").select("id").not("sent_at", "is", null)).length, leads: need<unknown[]>(await db.from("leads").select("id").eq("list_id", list)).length };
    assert.deepEqual([x.people, x.sent, x.leads], [direct.people, direct.sent, direct.leads]);
    assert.deepEqual([x.sent, x.delivered, x.replies, x.unsubscribes, x.optIns, x.leads, x.owners, x.booked, x.clients, x.money, x.campaigns], [2, 1, 1, 0, 1, 1, 1, 0, 0, 0, [campaign.name]]);
    assert.equal(results.byConnection.get(id)!.leads, 1);
    assert.ok(!("money" in (await api<{ all_lists: Record<string, number> }>("GET", "results")).all_lists), "the AI never reads money");
    const org = came.lead!.org_id;
    const biz = (await getBusiness(db, org))!;
    assert.equal(biz.from_list, "From the list ZZ Roofers, built by ZZ Muse");
    assert.ok((await listEvents(db, org, false, 1)).rows.some((e) => /From the list ZZ Roofers, built by ZZ Muse\./.test(e.body ?? "")));
    const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const report = await getReport(db, { from: day(-2), to: day(1) }, "America/New_York");
    const catalog = buildCatalog(report);
    const rows = listRows(tally(report, catalog, { from: day(-2), to: day(1) } as Parameters<typeof tally>[2]));
    assert.deepEqual([rows[0].name, rows[0].children!.map((r2) => [r2.name, r2.counts.leads])], ["Lists", [["ZZ Roofers, built by ZZ Muse", 1]]]);
  });

  await t.test("warm leads: refused while switched off; with it on, by the lead rules and quiet without proof", async () => {
    const args = { list_id: list, full_name: "Wanda Warm", email: email("warm"), business_name: "ZZ Warm Co", role: "owner", phone: "(305) 555-7655" };
    assert.ok(!operationsFor(me).some((o) => o.name === "add_warm_lead"));
    await changeAiConnection(db, id, { warm_leads: true });
    const on = await come();
    const r = await api<{ added: boolean; qualified: boolean; agreement: string }>("POST", "warm-leads", args, on);
    assert.ok(r.qualified && /nobody is written to/.test(r.agreement));
    const lead = need<Record<string, unknown>>(await db.from("leads").select("*").eq("email", email("warm")).single());
    assert.deepEqual([lead.warm, lead.quiet, lead.first_source, lead.utm_campaign, lead.list_id, lead.consent_at], [true, true, "ZZ Muse", "ZZ Roofers", list, null]);
    assert.ok(!mails.some((m) => m.to.includes(email("warm"))));
    await assert.rejects(api("POST", "warm-leads", args, on), /already/);
    await assert.rejects(api("POST", "warm-leads", { ...args, email: email("stop"), phone: "" }, on), /do not contact/);
    await api("POST", "warm-leads", { ...args, email: email("warm2"), phone: "(305) 555-7656", business_name: "ZZ Warm Two", agreed_at: new Date(Date.now() - 86_400_000).toISOString(), agreed_where: "https://x.example.com/form", agreed_words: "I agree to receive texts and emails from VERUS Operating Partners." }, on);
    const proven = need<Record<string, unknown>>(await db.from("leads").select("quiet, consent_at, consent_text").eq("email", email("warm2")).single());
    assert.ok(!proven.quiet && proven.consent_at && /texts and emails/.test(String(proven.consent_text)));
    const biz = (await getBusiness(db, lead.org_id as string))!;
    assert.ok(biz.warm && biz.from_list);
    assert.ok((await listEvents(db, lead.org_id as string, false, 1)).rows.some((e) => e.title === "Added as a warm lead by ZZ Muse"));
  });

  await t.test("wrong key, a new key, the switch and the limits", async () => {
    const check = (k: string) => checkApiKey(db, new Headers({ authorization: `Bearer ${k}` }));
    assert.equal(((await check(`${key.slice(0, -2)}zz`)) as { status: number }).status, 401);
    const fresh = await makeKey(db, { id, name: "ZZ Muse" }, null as never);
    assert.equal(((await check(key)) as { status: number }).status, 401, "the old key stops at once");
    assert.ok((await check(fresh)).ok);
    await changeAiConnection(db, id, { active: false });
    assert.deepEqual(await check(fresh), { ok: false, status: 403, error: "This connection is switched off in COMPASS." });
    const used = (await getAiConnection(db, id))!.today;
    await changeAiConnection(db, id, { active: true, per_day: used + 1 });
    assert.ok((await check(fresh)).ok);
    assert.match(((await check(fresh)) as { error: string }).error, /Today's limit/);
    await changeAiConnection(db, id, { per_day: 2000, per_minute: 1 });
    assert.match(((await check(fresh)) as { error: string }).error, /1 a minute/);
    assert.ok(!JSON.stringify(need(await db.from("ai_calls").select("*"))).includes(fresh) && !JSON.stringify(need(await db.from("api_keys").select("*"))).includes(fresh), "the key is stored nowhere");
  });
}
