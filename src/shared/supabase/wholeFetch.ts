// The fetch every database client of COMPASS uses (Stage 70). The database
// hands out at most 1,000 rows per request and says nothing when it cuts a list
// short. Here a read without a limit, or with one above that, goes on until the last
// row, in an order that can't repeat or skip one. An address too long because
// it names hundreds of IDs is asked in parts. Nothing else is changed.

export const MAX_ROWS = 1000;
/** Characters. The gateway in front of the database refuses far longer ones with no useful message. */
const MAX_URL = 6000;
const IDS_PER_PART = 100;

/** Tables whose key isn't "id". Views name one too. */
const KEYS: Record<string, string[]> = {
  funnel_people: ["person_id"],
  marketing_secrets: ["name"],
  meta_ad_daily: ["ad_id", "day"],
  email_stops: ["email"],
  text_stops: ["phone_key"],
  outside_client_months: ["month", "outside_client_id"],
  finance_dismissed_bills: ["key"],
  business_threads: ["org_id"],
  ad_names: ["key"],
  call_sheets: ["org_id"],
  call_stops: ["phone"],
  v_call_list: ["list_id", "id"],
  v_businesses: ["org_id"],
  v_billing: ["org_id"],
  v_threads: ["thread_key"],
  v_sources: ["source"],
  outreach_list_members: ["list_id", "prospect_id"],
  v_list_people: ["id", "list_id"],
  ai_connection_days: ["connection_id", "day"],
};

const tableOf = (url: URL): string | null => /\/rest\/v1\/(?!rpc\/)([a-z_0-9]+)$/.exec(url.pathname)?.[1] ?? null;

/** Adds the key as the last thing to sort by, so every row has one place. */
function inOrder(url: URL, table: string): void {
  const keys = KEYS[table] ?? ["id"];
  const now = url.searchParams.get("order");
  const named = new Set((now ?? "").split(",").map((o) => o.split(".")[0]));
  const order = [...(now ? [now] : []), ...keys.filter((k) => !named.has(k)).map((k) => `${k}.asc`)].join(",");
  url.searchParams.set("order", order);
}

const answer = (body: unknown, first: Response, range?: string): Response => {
  const headers = new Headers(first.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  if (range) headers.set("content-range", range);
  return new Response(JSON.stringify(body), { status: 200, statusText: "OK", headers });
};
const totalOf = (res: Response): number | null => {
  const total = res.headers.get("content-range")?.split("/")[1];
  return total && total !== "*" ? Number(total) : null;
};

async function wholeRead(url: URL, table: string, init: RequestInit, send: typeof fetch): Promise<Response> {
  const asked = url.searchParams.get("limit");
  const want = asked === null ? Infinity : Number(asked);
  if (want <= MAX_ROWS) return send(url, init);
  const start = Number(url.searchParams.get("offset") ?? 0);
  inOrder(url, table);
  url.searchParams.set("limit", String(Math.min(want, MAX_ROWS)));
  url.searchParams.set("offset", String(start));
  const first = await send(url, init);
  if (!first.ok) return first;
  const rows = (await first.clone().json().catch(() => null)) as unknown;
  if (!Array.isArray(rows) || rows.length < MAX_ROWS) return first;
  while (rows.length < want) {
    url.searchParams.set("limit", String(Math.min(want - rows.length, MAX_ROWS)));
    url.searchParams.set("offset", String(start + rows.length));
    const next = await send(url, init);
    // Past the end is "no more rows"; anything else must not look like a whole list.
    if (next.status === 416) break;
    if (!next.ok) return next;
    const more = (await next.json()) as unknown[];
    rows.push(...more);
    if (more.length < MAX_ROWS) break;
  }
  return answer(rows, first, `${start}-${start + rows.length - 1}/${totalOf(first) ?? "*"}`);
}

/** The one filter of the form in.(a,b,c) that makes the address too long. */
function longList(url: URL): { key: string; values: string[] } | null {
  if (url.href.length <= MAX_URL) return null;
  const lists = [...url.searchParams].filter(([, v]) => /^in\.\(.*\)$/.test(v)).sort((a, b) => b[1].length - a[1].length);
  if (!lists.length) return null;
  const [key, value] = lists[0];
  const values = value.slice(4, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) ?? [];
  return values.length > IDS_PER_PART ? { key, values: [...new Set(values)] } : null;
}

type Row = Record<string, unknown>;
function compare(order: string) {
  const keys = order.split(",").map((o) => {
    const [name, ...rest] = o.split(".");
    return { name, up: !rest.includes("desc"), nullsFirst: rest.includes("nullsfirst") || (rest.includes("desc") && !rest.includes("nullslast")) };
  });
  return (a: Row, b: Row): number => {
    for (const { name, up, nullsFirst } of keys) {
      const [x, y] = [a[name], b[name]];
      if (x === y) continue;
      if (x == null || y == null) return (x == null) === nullsFirst ? -1 : 1;
      const d = typeof x === "number" && typeof y === "number" ? x - y : String(x) < String(y) ? -1 : String(x) > String(y) ? 1 : 0;
      if (d) return up ? d : -d;
    }
    return 0;
  };
}

async function inParts(url: URL, list: { key: string; values: string[] }, one: (part: URL) => Promise<Response>): Promise<Response> {
  const order = url.searchParams.get("order");
  const limit = url.searchParams.get("limit");
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const rows: Row[] = [];
  let [first, total, counted]: [Response | null, number, boolean] = [null, 0, false];
  for (let i = 0; i < list.values.length; i += IDS_PER_PART) {
    const part = new URL(url);
    part.searchParams.set(list.key, `in.(${list.values.slice(i, i + IDS_PER_PART).join(",")})`);
    // Each part may hold the whole page, so the page is cut from all of them together.
    part.searchParams.delete("offset");
    if (limit !== null) part.searchParams.set("limit", String(Number(limit) + offset));
    const res = await one(part);
    if (!res.ok) return res;
    first ??= res;
    const n = totalOf(res);
    if (n !== null) [total, counted] = [total + n, true];
    const body = (await res.clone().json().catch(() => null)) as unknown;
    if (Array.isArray(body)) rows.push(...(body as Row[]));
  }
  if (order) {
    const names = order.split(",").map((o) => o.split(".")[0]);
    const missing = rows.length && names.find((n) => !(n in rows[0]));
    if (missing) throw new Error(`A list this long is asked in parts, so the column it is sorted by must be selected: ${missing}`);
    rows.sort(compare(order));
  }
  const cut = limit === null && !offset ? rows : rows.slice(offset, limit === null ? undefined : offset + Number(limit));
  return answer(cut, first!, `${cut.length ? `${offset}-${offset + cut.length - 1}` : "*"}/${counted ? total : "*"}`);
}

export function makeWholeFetch(send: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init = {}) => {
    const method = (init.method ?? "GET").toUpperCase();
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    const table = tableOf(url);
    if (!table || input instanceof Request) return send(input, init);
    const accept = new Headers(init.headers).get("accept") ?? "";
    const oneRow = accept.includes("vnd.pgrst.object");
    const read = (u: URL) => (method === "GET" && !oneRow ? wholeRead(u, table, init, send) : send(u, init));
    const list = oneRow || method === "POST" ? null : longList(url);
    return list ? inParts(url, list, read) : read(url);
  };
}
export const wholeFetch = makeWholeFetch();
