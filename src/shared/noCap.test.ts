// Stage 70, a standing rule: no list, total, job or export may stop at 1,000 rows, or at any other number, without saying so.
// These read the code. What the database really answers is checked by large.db.test.ts.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { makeWholeFetch, MAX_ROWS } from "./supabase/wholeFetch";

const files = readdirSync("src", { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /\.tsx?$/.test(f.name) && !/\.test\.ts$/.test(f.name) && f.name !== "testDb.ts")
  .map((f) => ({ path: join(f.parentPath, f.name), text: readFileSync(join(f.parentPath, f.name), "utf8") }));

test("no cap: every database client on the server reads to the last row", () => {
  const makers = files.filter((f) => /from "@supabase\/(supabase-js|ssr)"/.test(f.text) && /\bcreate(Supabase|Server|Browser)?Client(?:\s+as\s+\w+)?\b(?=[^;]*from "@supabase)/.test(f.text)).map((f) => f.path);
  assert.deepEqual(makers.sort(), ["src/proxy.ts", "src/shared/supabase/admin.ts", "src/shared/supabase/client.ts", "src/shared/supabase/server.ts"], "make a client through src/shared/supabase only");
  for (const p of ["admin", "server"]) assert.match(readFileSync(`src/shared/supabase/${p}.ts`, "utf8"), /global: \{[^}]*fetch: wholeFetch/, p);
  // The browser's client signs people in and reads no lists.
  for (const f of files.filter((x) => /shared\/supabase\/client"/.test(x.text))) assert.doesNotMatch(f.text, /\.from\("/, f.path);
  assert.doesNotMatch(readFileSync("src/proxy.ts", "utf8"), /\.from\("/);
  for (const f of files.filter((x) => x.path !== "src/shared/supabase/wholeFetch.ts")) assert.doesNotMatch(f.text, /rest\/v1/, f.path);
});

test("no cap: a read that stops early says why, in a comment that starts with \"limit:\"", () => {
  const silent: string[] = [];
  for (const f of files) {
    const lines = f.text.split("\n");
    for (const m of f.text.matchAll(/\.limit\(\s*([^),]+)/g)) {
      if (m[1].trim() === "1") continue;
      const n = f.text.slice(0, m.index).split("\n").length;
      const constant = /^[A-Z_]+$/.test(m[1].trim()) ? lines.findIndex((l) => l.includes(`const ${m[1].trim()} =`)) + 1 : n;
      if (![n, constant].some((at) => lines.slice(Math.max(0, at - 4), at).join("\n").includes("limit:"))) silent.push(`${f.path}:${n}`);
    }
  }
  assert.deepEqual(silent, []);
});

test("no cap: a page of a list comes from readPage, with the true total", () => {
  const ranges = files.filter((f) => /\.range\(/.test(f.text)).map((f) => f.path).sort();
  assert.deepEqual(ranges, ["src/modules/finance/rows.ts", "src/modules/integrations/ai/operations.ts", "src/modules/integrations/operations.ts", "src/shared/paging.ts"], "use readPage() for a new list");
  const uncounted = files.flatMap((f) => [...f.text.matchAll(/readPage(?:<[^(]*>)?\(\s*(?:async )?\(\)/g)].filter((m) => {
    const read = f.text.slice(m.index, m.index! + 900);
    // Some pages share their filters with their counts, in filtered().
    return !/count: "exact"/.test(read) && !(/=>\s*filtered\(/.test(read) && /function filtered[\s\S]{0,400}count: "exact"/.test(f.text));
  }).map(() => f.path));
  assert.deepEqual(uncounted, []);
  const noPager = files.filter((f) => /<\w*Table\b[^>]*\bpartial\b/.test(f.text) && f.path.startsWith("src/app") && !/<(Pager|ListScreen)\b/.test(f.text)).map((f) => f.path);
  assert.deepEqual(noPager, [], "a table that shows one page needs a way to the others");
});

test("no cap: a database function that answers in rows is asked for few enough", () => {
  const few: Record<string, string> = { fn_outreach_known: "500 addresses at a time, one row each", fn_followup_results: "one row per plan" };
  const sql = readdirSync("supabase/migrations").sort().map((f) => readFileSync(`supabase/migrations/${f}`, "utf8")).join("\n");
  for (const f of files)
    for (const [, name] of f.text.matchAll(/\.rpc\("(\w+)"/g)) {
      const made = [...sql.matchAll(new RegExp(`create or replace function public\\.${name}\\([\\s\\S]*?\\breturns\\s+(\\w+)`, "g"))].at(-1);
      assert.ok(made, `${name} is in no migration`);
      if (/^(table|setof)$/i.test(made[1])) assert.ok(few[name], `${name} returns rows, and the database hands out 1,000 at most. Return jsonb, or read a view.`);
    }
});

test("no cap: reading goes on until the last row, in parts when the address is long, and never hides an error", async () => {
  const all = Array.from({ length: 2345 }, (_, i) => ({ id: String(i).padStart(5, "0"), org: String(i % 7) }));
  const asked: URL[] = [];
  let failAt = Infinity;
  const server = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    asked.push(url);
    if (asked.length >= failAt) return new Response('{"message":"down"}', { status: 500 });
    const [limit, offset] = [Math.min(Number(url.searchParams.get("limit") ?? 1e9), MAX_ROWS), Number(url.searchParams.get("offset") ?? 0)];
    const ids = /^in\.\((.*)\)$/.exec(url.searchParams.get("id") ?? "")?.[1].split(",");
    const rows = (ids ? all.filter((r) => ids.includes(r.id)) : all).slice(offset, offset + limit);
    return new Response(JSON.stringify(rows), { status: 200, headers: { "content-range": `${offset}-${offset + rows.length - 1}/*` } });
  }) as typeof fetch;
  const read = async (query: string) => (await makeWholeFetch(server)(`http://db.test/rest/v1/leads${query}`)).json();
  assert.equal(((await read("")) as unknown[]).length, 2345);
  assert.ok(asked.every((u) => u.searchParams.get("order") === "id.asc"), "in an order that can't skip or repeat a row");
  assert.equal(((await read("?limit=1500")) as unknown[]).length, 1500);
  assert.equal(((await read(`?id=in.(${all.map((r) => r.id).join(",")})`)) as unknown[]).length, 2345);
  assert.ok(asked.every((u) => u.href.length < 7000));
  asked.length = 0;
  failAt = 2;
  assert.equal((await makeWholeFetch(server)("http://db.test/rest/v1/leads")).status, 500, "half a list must not look like a whole one");
});
