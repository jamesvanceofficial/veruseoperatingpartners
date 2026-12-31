// Stage 64: signing, retries, inbound checks, API keys, MCP, and what happens to secrets.
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { testDb, type Row } from "@/shared/testDb";
import { checkApiKey, createApiKey, KEY_PER_MINUTE, listApiKeys, revokeApiKey, type ApiCaller, type Permission } from "./apiKeys";
import { listConnections, readConnection, saveApolloKey, saveConnection, testConnection } from "./connections";
import { RETRY_MINUTES, SWITCH_OFF_AFTER } from "./events";
import { receive } from "./inbound";
import { cleanFieldMapping, pathsIn, readFields, roleFrom, suggestMapping, teamSizeFrom, valueAt } from "./mapping";
import { handleMcp, MODERN, originAllowed } from "./mcpServer";
import { argumentProblem, matchRoute, OPERATIONS, runOperation } from "./operations";
import { addressProblem, isPrivateAddress, type Sender } from "./outbound";
import { RecordError } from "./records";
import { last4, open, sameSecret, seal, withoutSecrets } from "./secretBox";
import { isSignedBy, newWebhookSecret, signedHeaders } from "./signing";
import { runDeliveries, sendTestEvent } from "./webhooksOut";

process.env.SUPABASE_SECRET_KEY = "a-test-value-that-opens-nothing";
delete process.env.RESEND_API_KEY;
globalThis.fetch = () => Promise.reject(new Error("no network in tests"));

/** Everything a test logged, to look for secrets in. */
async function logged(run: () => Promise<void>): Promise<string> {
  const lines: unknown[][] = [];
  const real = { log: console.log, error: console.error, warn: console.warn };
  for (const k of ["log", "error", "warn"] as const) console[k] = (...a: unknown[]) => void lines.push(a);
  try {
    await run();
  } finally {
    Object.assign(console, real);
  }
  return JSON.stringify(lines);
}

test("secrets: sealed, bound to their purpose, and only the last four shown", () => {
  const sealed = seal("connection", "super-secret-value");
  assert.ok(!sealed.includes("super"));
  assert.notEqual(sealed, seal("connection", "super-secret-value"));
  assert.equal(open("connection", sealed), "super-secret-value");
  assert.throws(() => open("webhook-in", sealed), /can't be read/);
  assert.throws(() => open("connection", `${sealed.slice(0, -4)}AAAA`), /can't be read/);
  assert.equal(last4("super-secret-value"), "alue");
  assert.equal(last4("short"), "");
  assert.ok(sameSecret("a", "a") && !sameSecret("a", "b"));
  const echoed = withoutSecrets(`bad key ab+cd/ef ${encodeURIComponent("ab+cd/ef")} ${Buffer.from("ab+cd/ef").toString("base64")}`, ["ab+cd/ef"]);
  assert.equal(echoed, "bad key (hidden) (hidden) (hidden)");
});

test("connections: a secret never comes back out, not on the screen, in an error or in a log", async () => {
  const SECRET = "sk-live-0123456789abcdef";
  const { db, tables } = testDb({ marketing_settings: [{ id: 1 }], integration_connections: [] });
  const input = readConnection({ name: "Thing", base_url: "https://api.thing.com", auth_type: "header", header_name: "x-api-key", secret: SECRET }, "custom", false);
  assert.ok(typeof input !== "string");
  let shown: unknown;
  let result: unknown;
  const logs = await logged(async () => {
    const id = await saveConnection(db, "custom", null, input);
    await saveApolloKey(db, SECRET);
    result = await testConnection(db, id, async (_url, req) => {
      assert.equal(req.headers!["x-api-key"], SECRET, "it is sent only in the header");
      throw new Error(`refused key ${SECRET}`);
    });
    const { custom, builtIn } = await listConnections(db);
    shown = { custom, builtIn };
  });
  const all = JSON.stringify([shown, result, logs, tables]);
  assert.ok(!all.includes(SECRET));
  assert.ok(!JSON.stringify(shown).includes(String(tables.integration_connections[0].secret_ciphertext)), "nor the sealed form");
  assert.match(JSON.stringify(shown), /"secret_last4":"cdef"/);
  await saveConnection(db, "custom", tables.integration_connections[0].id as string, { ...input, secret: null, notes: "n" });
  assert.equal(open("connection", tables.integration_connections[0].secret_ciphertext as string), SECRET, "a blank secret keeps the one on file");
});

test("connections: only public https addresses", () => {
  assert.equal(addressProblem("https://api.example.com/x"), null);
  for (const bad of ["http://api.example.com", "ftp://x.com", "x", "https://localhost", "https://127.0.0.1", "https://10.1.2.3", "https://192.168.1.1", "https://169.254.169.254/latest", "https://[::1]", "https://db.internal", "https://u:p@x.com"]) assert.ok(addressProblem(bad), bad);
  for (const ip of ["::ffff:10.0.0.1", "fd00::1", "100.64.0.1", "0.0.0.0", "nonsense"]) assert.ok(isPrivateAddress(ip), ip);
  assert.ok(!isPrivateAddress("93.184.216.34"));
});

test("signing: the Standard Webhooks way, refused when changed, late or from another secret", () => {
  const secret = newWebhookSecret();
  const now = 1_800_000_000_000;
  const h = signedHeaders(secret, "msg_1", '{"a":1}', now);
  const by = createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update('msg_1.1800000000.{"a":1}').digest("base64");
  assert.equal(h["webhook-signature"], `v1,${by}`);
  const check = (body = '{"a":1}', at = now, s = secret, extra: Record<string, string> = {}) => isSignedBy(s, new Headers({ ...h, ...extra }), body, at);
  assert.ok(check());
  assert.ok(check(undefined, undefined, undefined, { "webhook-signature": `v1,wrong ${h["webhook-signature"]}` }));
  assert.ok(!check('{"a":2}'));
  assert.ok(!check(undefined, now + 301_000));
  assert.ok(!check(undefined, now - 301_000));
  assert.ok(!check(undefined, now, newWebhookSecret()));
  assert.ok(!check(undefined, now, secret, { "webhook-id": "msg_2" }));
});

// ---------- webhooks out ----------

function outbox(deliveries = 1) {
  const secret = newWebhookSecret();
  const w = testDb({
    webhook_endpoints: [{ id: "e", name: "Receiver", url: "https://hooks.example.com/x", events: ["lead.created"], secret_ciphertext: seal("webhook-out", secret), active: true, failures_in_row: 0, off_reason: null }],
    webhook_deliveries: Array.from({ length: deliveries }, (_, i) => ({ id: `d${i}`, endpoint_id: "e", event_key: `lead.created:${i}`, event: "lead.created", data: { lead_id: i }, status: "queued", attempts: 0, next_attempt_at: "2000-01-01T00:00:00.000Z", created_at: "2027-01-01T00:00:00.000Z" })),
    profiles: [],
  });
  return { ...w, secret };
}
const answer = (status: number): Sender => async () => ({ status, headers: {}, body: "" });

test("webhooks out: signed, logged, once", async () => {
  const { db, tables, secret } = outbox();
  const now = Date.parse("2027-01-02T00:00:00Z");
  let calls = 0;
  const send: Sender = async (url, req) => {
    calls++;
    assert.equal(url, "https://hooks.example.com/x");
    assert.ok(isSignedBy(secret, new Headers(req.headers), req.body!, now));
    assert.deepEqual(JSON.parse(req.body!), { id: "d0", type: "lead.created", created_at: "2027-01-01T00:00:00.000Z", data: { lead_id: 0 } });
    return { status: 204, headers: {}, body: "" };
  };
  await runDeliveries(db, send, now);
  await runDeliveries(db, send, now);
  assert.equal(calls, 1);
  assert.deepEqual([tables.webhook_deliveries[0].status, tables.webhook_deliveries[0].response_code], ["delivered", 204]);
});

test("webhooks out: six more tries, each wait longer, then it gives up", async () => {
  const { db, tables } = outbox();
  let now = Date.parse("2027-01-02T00:00:00Z");
  const waits: number[] = [];
  for (let i = 0; i < 10; i++) {
    await runDeliveries(db, answer(500), now);
    const d = tables.webhook_deliveries[0];
    if (d.status === "failed") break;
    waits.push((Date.parse(d.next_attempt_at as string) - now) / 60_000);
    assert.deepEqual(await runDeliveries(db, answer(200), now), { sent: 0, failed: 0 }, "not before its time");
    now = Date.parse(d.next_attempt_at as string);
  }
  assert.deepEqual(waits, [...RETRY_MINUTES]);
  assert.equal(waits.length, 6);
  assert.deepEqual([tables.webhook_deliveries[0].attempts, tables.webhook_deliveries[0].status, tables.webhook_deliveries[0].response_code], [7, "failed", 500]);
});

test("webhooks out: 20 failures in a row switch it off; one success starts the count again", async () => {
  const { db, tables } = outbox(SWITCH_OFF_AFTER + 5);
  const logs = await logged(async () => void (await runDeliveries(db, answer(500), Date.parse("2027-01-02T00:00:00Z"))));
  const e = tables.webhook_endpoints[0];
  assert.deepEqual([e.active, e.failures_in_row], [false, 20]);
  assert.match(String(e.off_reason), /after 20 failed tries/);
  assert.ok(logs.includes("switch-off notice"), "the owner is told");
  assert.ok(tables.webhook_deliveries.every((d) => d.status === "failed"), "nothing waits for a destination that is off");

  const again = outbox(2);
  again.tables.webhook_endpoints[0].failures_in_row = 19;
  await runDeliveries(again.db, answer(200), Date.parse("2027-01-02T00:00:00Z"));
  assert.equal(again.tables.webhook_endpoints[0].failures_in_row, 0);
  assert.deepEqual(await sendTestEvent(again.db, "e", answer(404)), { ok: false, message: "Not delivered. It answered with 404." });
  assert.equal(again.tables.webhook_endpoints[0].failures_in_row, 0, "a test doesn't count against it");
});

// ---------- webhooks in ----------

test("mapping: finds, guesses and fixes values, and takes nothing that wasn't sent", () => {
  const payload = { contact: { Email: "a@b.com", name: "Pat", tags: ["x", "y"] }, Role: "Owner or partner" };
  assert.deepEqual(pathsIn(payload), ["contact.Email", "contact.name", "contact.tags.0", "contact.tags.1", "Role"]);
  assert.deepEqual(suggestMapping(payload, "create_lead"), { email: "contact.Email", full_name: "contact.name", role: "Role" });
  assert.equal(valueAt(payload, "contact.tags"), "x, y");
  assert.equal(valueAt(payload, "=owner"), "owner");
  for (const none of ["contact", "constructor.name", "__proto__", "contact.nope.x"]) assert.equal(valueAt(payload, none), null, none);
  assert.deepEqual(cleanFieldMapping({ note: " text ", email: 5, hack: "x" }, "add_note"), { note: "text" });
  const read = readFields({ text: "" }, { note: "text" }, "add_note");
  assert.ok(!read.ok && /nothing at "text"/.test(read.error));
  assert.equal(roleFrom("Owner or partner"), "owner");
  assert.equal(roleFrom("CEO"), null, "never a guess");
  assert.deepEqual(["1", "4", "20", "300", "0", "many"].map(teamSizeFrom), ["1", "2-5", "6-20", "51+", null, null]);
});

let hookId = 0;
function inbox(over: Row = {}) {
  const secret = newWebhookSecret();
  const w = testDb({ inbound_webhooks: [{ id: `h${hookId++}`, name: "Zap", address_token: "tok", purpose: "add_note", secret_ciphertext: seal("webhook-in", secret), mapping: { company: "org", note: "text" }, active: true, ...over }], inbound_calls: [], organizations: [{ id: "org1", name: "Acme" }], contacts: [], communication_log: [] });
  const call = (body: string, headers: Record<string, string> = { "x-webhook-secret": secret }, now = Date.parse("2027-01-02T00:00:00Z")) => receive(w.db, "tok", new Headers({ "content-type": "application/json", ...headers }), body, now);
  return { ...w, secret, call };
}

test("webhooks in: secret or signature, or nothing happens", async () => {
  const { call, secret, tables, db } = inbox();
  const body = JSON.stringify({ org: "acme", text: "Hello" });
  const now = Date.parse("2027-01-02T00:00:00Z");
  assert.equal((await call(body, {})).status, 401);
  assert.equal((await call(body, { "x-webhook-secret": "wrong" })).status, 401);
  assert.equal((await call(body, { ...signedHeaders(newWebhookSecret(), "1", body, now), "x-webhook-secret": secret })).status, 401, "a wrong signature isn't saved by the header");
  assert.equal(tables.communication_log.length, 0);
  assert.equal((await call(body, signedHeaders(secret, "1", body, now))).status, 200);
  assert.equal((await call(JSON.stringify({ org: "acme", text: "Again" }), { authorization: `Bearer ${secret}` })).status, 200);
  assert.deepEqual(tables.communication_log.map((n) => [n.org_id, n.body, n.subject]), [["org1", "Hello", "From Zap"], ["org1", "Again", "From Zap"]]);
  assert.equal((await receive(db, "other", new Headers(), body)).status, 404);
  assert.ok(!JSON.stringify(tables.inbound_calls).includes(secret));
});

test("webhooks in: the same call twice is done once; one that failed can be sent again", async () => {
  const { call, secret, tables } = inbox();
  const body = JSON.stringify({ org: "acme", text: "Hello" });
  await call(body);
  assert.deepEqual((await call(body)).body, { ok: true, duplicate: true });
  await call(JSON.stringify({ org: "acme", text: "Other words" }), { "x-webhook-secret": secret, "webhook-id": "7" });
  await call(JSON.stringify({ org: "acme", text: "New words" }), { "x-webhook-secret": secret, "webhook-id": "7" });
  assert.equal(tables.communication_log.length, 2);
  const late = JSON.stringify({ org: "Beta", text: "Hi" });
  assert.equal((await call(late)).status, 404);
  tables.organizations.push({ id: "org2", name: "Beta" });
  assert.equal((await call(late)).status, 200);
  assert.equal((await call("not json")).status, 400);
  assert.deepEqual(tables.inbound_calls.map((c) => c.result), ["accepted", "duplicate", "accepted", "duplicate", "failed", "accepted", "failed"]);
});

test("webhooks in: 60 a minute, and a switched-off address is gone", async () => {
  const { call, tables } = inbox();
  for (let i = 0; i < 60; i++) assert.equal((await call(JSON.stringify({ org: "acme", text: `n${i}` }))).status, 200);
  assert.equal((await call("{}")).status, 429);
  assert.equal((await call("{}")).status, 429);
  assert.equal(tables.inbound_calls.filter((c) => c.response_code === 429).length, 1, "written down once");
  assert.equal((await call(JSON.stringify({ org: "acme", text: "later" }), undefined, Date.parse("2027-01-02T00:01:01Z"))).status, 200);
  assert.equal((await inbox({ active: false }).call("{}")).status, 404);
});

// ---------- API keys and MCP ----------

const caller = (...permissions: Permission[]): ApiCaller => ({ id: "k", name: "Test key", permissions });

test("API keys: stored as a fingerprint, limited, and dead the moment they are revoked", async () => {
  const { db, tables } = testDb({ api_keys: [] });
  const { id, key } = await createApiKey(db, "Zap", ["read"], "u");
  assert.ok(!JSON.stringify(tables).includes(key));
  assert.ok(!JSON.stringify((await listApiKeys(db)).map((k) => k.last4)).includes(key));
  const bearer = (k: string) => new Headers({ authorization: `Bearer ${k}` });
  const now = Date.now();
  const first = await checkApiKey(db, bearer(key), now);
  assert.ok(first.ok && first.caller.permissions[0] === "read");
  assert.ok(tables.api_keys[0].last_used_at);
  for (const h of [new Headers(), bearer(`${key.slice(0, -1)}${key.endsWith("A") ? "B" : "A"}`), new Headers({ "x-api-key": key }), bearer("")]) assert.equal((await checkApiKey(db, h, now)).ok, false);
  for (let i = 1; i < KEY_PER_MINUTE; i++) await checkApiKey(db, bearer(key), now);
  const over = await checkApiKey(db, bearer(key), now);
  assert.ok(!over.ok && over.status === 429);
  assert.equal(await revokeApiKey(db, id), "Zap");
  assert.equal(await revokeApiKey(db, id), null);
  const dead = await checkApiKey(db, bearer(key), now + 120_000);
  assert.ok(!dead.ok && dead.status === 401);
});

test("API: permission first, then the fields; every write is in the audit list", async () => {
  const { db, tables } = testDb({ organizations: [{ id: "00000000-0000-4000-8000-000000000001", name: "Acme" }], communication_log: [], integration_audit: [] });
  const op = (name: string) => OPERATIONS.find((o) => o.name === name)!;
  const note = { company_id: "00000000-0000-4000-8000-000000000001", note: "Hi" };
  const status = (s: number) => (e: unknown) => e instanceof RecordError && e.status === s;
  await assert.rejects(runOperation(db, op("create_note"), caller("read", "write_records"), note), status(403));
  await assert.rejects(runOperation(db, op("create_note"), caller("write_notes"), { note: "Hi" }), status(400));
  await assert.rejects(runOperation(db, op("search_companies"), caller("write_notes"), {}), status(403));
  assert.equal(tables.communication_log.length, 0);
  await runOperation(db, op("create_note"), caller("write_notes"), note);
  assert.deepEqual([tables.communication_log.length, tables.integration_audit.length], [1, 1]);
  await runOperation(db, op("get_company"), caller("read"), { id: note.company_id });
  assert.equal(tables.integration_audit.length, 1, "reading isn't written down");
  assert.match(argumentProblem(op("search_leads"), { limit: 500 })!, /from 1 to 100/);
  assert.match(argumentProblem(op("move_pipeline_stage"), { id: note.company_id, stage: "won" })!, /one of/);
  assert.match(argumentProblem(op("get_lead"), { id: "x' or 1=1" })!, /valid ID/);
  assert.match(argumentProblem(op("create_task"), { title: "x", constructor: "y" })!, /no field/);
});

test("API: nothing sends, launches, deletes, or hands out a private link", () => {
  assert.ok(OPERATIONS.every((o) => ["GET", "POST", "PATCH"].includes(o.method)));
  assert.ok(OPERATIONS.every((o) => !/send|launch|delete|resume|stripe|meta/i.test(o.name)));
  assert.ok(OPERATIONS.every((o) => (o.method === "GET") === (o.permission === "read")));
  const found = matchRoute("GET", ["companies", "abc"]);
  assert.ok(found && found !== "wrong method" && found.op.name === "get_company" && found.id === "abc");
  assert.equal(matchRoute("DELETE", ["companies", "abc"]), "wrong method");
  assert.equal(matchRoute("GET", ["nope"]), null);
});

test("MCP: today's protocol, the older handshake, and only the tools a key may use", async () => {
  const { db, tables } = testDb({ organizations: [{ id: "00000000-0000-4000-8000-000000000001", name: "Acme" }], communication_log: [], integration_audit: [] });
  const meta = { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientCapabilities": {} };
  const modern = (method: string, params: Row, who: ApiCaller, extra: Record<string, string> = {}) => handleMcp(db, who, new Headers({ "mcp-protocol-version": MODERN, "mcp-method": method, ...(params.name ? { "mcp-name": String(params.name) } : {}), ...extra }), JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: { ...params, _meta: meta } }));
  const result = (a: { body: unknown }) => (a.body as { result: Record<string, unknown> }).result;
  const names = async (who: ApiCaller) => (result(await modern("tools/list", {}, who)).tools as { name: string }[]).map((t) => t.name);
  const reads = await names(caller("read"));
  for (const t of ["search_companies", "get_contact", "search_leads", "get_pipeline_business", "search_proposals", "search_meetings", "search_tasks", "get_marketing_figures", "get_outreach_figures"]) assert.ok(reads.includes(t), t);
  assert.ok(!reads.some((n) => /create|update|move/.test(n)));
  assert.deepEqual((await names(caller("write_notes"))).sort(), ["create_note", "create_task", "update_note", "update_task"]);

  const read = result(await modern("tools/call", { name: "search_companies", arguments: {} }, caller("read")));
  assert.equal((read.structuredContent as { total: number }).total, 1);
  const args = { company_id: "00000000-0000-4000-8000-000000000001", note: "From MCP" };
  assert.equal((await modern("tools/call", { name: "create_note", arguments: args }, caller("read"))).status, 400, "unknown to a key that may only read");
  assert.equal(tables.communication_log.length, 0);
  assert.equal(result(await modern("tools/call", { name: "create_note", arguments: args }, caller("read", "write_notes"))).isError, false);
  assert.equal(tables.communication_log.length, 1);
  assert.equal(result(await modern("tools/call", { name: "create_note", arguments: { note: "x" } }, caller("write_notes"))).isError, true);

  assert.equal((await modern("tools/list", {}, caller("read"), { "mcp-method": "ping" })).status, 400);
  assert.equal((await modern("nope", {}, caller("read"))).status, 404);
  const old = (method: string, params: Row = {}) => handleMcp(db, caller("read"), new Headers(), JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }));
  assert.equal(result(await old("initialize", { protocolVersion: "2025-06-18" })).protocolVersion, "2025-06-18");
  assert.ok((result(await old("tools/list")).tools as unknown[]).length);
  assert.equal((await handleMcp(db, caller("read"), new Headers(), "{")).status, 400);
  assert.equal((await handleMcp(db, caller("read"), new Headers(), '{"jsonrpc":"2.0","method":"notifications/initialized"}')).status, 202);
  assert.ok(originAllowed(new Headers(), "https://a.com") && !originAllowed(new Headers({ origin: "https://evil.com" }), "https://a.com"));
});
