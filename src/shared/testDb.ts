// Tests only. A small in-memory stand-in for the database client: the filters our modules use, nothing more. Embedded selects return the plain row.
import type { SupabaseClient } from "@supabase/supabase-js";

export type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;
const UNIQUE: Record<string, string[]> = { automated_emails: ["dedupe_key"], build_packages: ["proposal_id"], email_stops: ["email"], outreach_prospects: ["email", "solo_phone"], call_stops: ["phone"], outreach_lists: ["name"], stripe_payments: ["id"], assistant_conversations: ["token"], assistant_messages: ["provider_id"], text_stops: ["phone_key"], assessment_drafts: ["token", "form_token"] };
/** Rules over more than one column. */
const UNIQUE_TOGETHER: Record<string, string[]> = { client_payments: ["proposal_id", "number"], outreach_enrollments: ["campaign_id", "prospect_id"], outreach_messages: ["enrollment_id", "step"], outreach_list_members: ["list_id", "prospect_id"], inbound_calls: ["webhook_id", "dedupe_key"], webhook_deliveries: ["endpoint_id", "event_key"] };
/** Column defaults the database fills in. */
const DEFAULTS: Record<string, Row> = { automated_emails: { status: "queued", attempts: 0 }, proposals: { status: "draft", platforms: [] }, client_payments: { paid_on: null, paid_source: null, marked_at: null, stripe_charge_id: null, ignored_charge_ids: [] },
  outreach_enrollments: { status: "active", stop_reason: null, next_step: 1, next_at: "2000-01-01T00:00:00.000Z", first_sent_at: null }, api_keys: { last_used_at: null, revoked_at: null }, webhook_deliveries: { status: "queued", attempts: 0, next_attempt_at: "2000-01-01T00:00:00.000Z" }, inbound_calls: { received_at: "2027-01-01T00:00:00.000Z" }, call_bookings: { status: "booked", invite_sequence: 0, counted_held_at: null }, meetings: { cancelled_at: null },
  assistant_conversations: { status: "active", status_reason: null, taken_over_at: null, handed_back_at: null, can_book: false, verified: false, booking_id: null, booked_at: null, submission_id: null, lead_id: null, org_id: null, source: "Direct", time_zone: null, unread: 0, first_inbound_at: null },
  assistant_messages: { error: null, provider_id: null, email_id: null, attempts: 0, attempted_at: null }, assessment_drafts: { finished_at: null } };

class Query {
  private filters: ((r: Row) => boolean)[] = [];
  private action: { kind: "select" | "update" | "delete" | "insert"; rows?: Row[]; ignore?: boolean; merge?: boolean } = { kind: "select" };
  private sorts: { key: string; up: boolean }[] = [];
  private max = Infinity;
  private skip = 0;
  private one: "single" | "maybe" | null = null;
  private tables: Tables;
  private name: string;
  constructor(tables: Tables, name: string) {
    this.tables = tables;
    this.name = name;
  }
  private where(f: (r: Row) => boolean) { this.filters.push(f); return this; }
  select() { return this; }
  insert(v: Row | Row[]) { this.action = { kind: "insert", rows: Array.isArray(v) ? v : [v] }; return this; }
  upsert(v: Row | Row[], o: { ignoreDuplicates?: boolean } = {}) { this.action = { kind: "insert", rows: Array.isArray(v) ? v : [v], ignore: true, merge: !o.ignoreDuplicates }; return this; }
  update(v: Row) { this.action = { kind: "update", rows: [v] }; return this; }
  delete() { this.action = { kind: "delete" }; return this; }
  eq(k: string, v: unknown) { return this.where((r) => (r[k] ?? null) === v); }
  neq(k: string, v: unknown) { return this.where((r) => (r[k] ?? null) !== v); }
  is(k: string, v: unknown) { return this.where((r) => (r[k] ?? null) === v); }
  in(k: string, v: unknown[]) { return this.where((r) => v.includes(r[k])); }
  lte(k: string, v: string) { return this.where((r) => String(r[k]) <= v); }
  gt(k: string, v: string) { return this.where((r) => r[k] != null && String(r[k]) > v); }
  lt(k: string, v: string) { return this.where((r) => r[k] != null && String(r[k]) < v); }
  /** No wildcards: our callers match a whole address, ignoring case. */
  ilike(k: string, v: string) { return this.where((r) => String(r[k] ?? "").toLowerCase() === v.replace(/\\(.)/g, "$1").toLowerCase()); }
  gte(k: string, v: string) { return this.where((r) => String(r[k]) >= v); }
  contains(k: string, v: unknown[]) { return this.where((r) => v.every((x) => ((r[k] as unknown[]) ?? []).includes(x))); }
  range(from: number, to: number) { this.skip = from; this.max = to - from + 1; return this; }
  not(k: string, op: string, v: unknown) {
    if (op !== "is") throw new Error(`testDb: not(${op})`);
    return this.where((r) => (r[k] ?? null) !== v);
  }
  /** eq, gte and "not is null", alone or inside and(). Anything else fails the test instead of guessing. */
  or(filter: string) { return this.where((r) => (filter.match(/and\([^)]*\)|[^,]+/g) ?? []).some((part) => (/^and\((.*)\)$/.exec(part)?.[1] ?? part).split(",").every((one) => {
    const [, k, op, raw] = /^(\w+)\.(eq|gte|not\.is)\.(.*)$/.exec(one) ?? [];
    if (!k || (op === "not.is" && raw !== "null")) throw new Error(`testDb: or(${filter})`);
    const v = raw.replace(/^"|"$/g, "");
    return op === "eq" ? String(r[k] ?? "") === v : op === "gte" ? r[k] != null && String(r[k]) >= v : r[k] != null;
  }))); }
  order(key: string, o: { ascending?: boolean } = {}) { this.sorts.push({ key, up: o.ascending !== false }); return this; }
  limit(n: number) { this.max = n; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }

  private run(): { data: unknown; error: { message: string; code?: string } | null; count: number } {
    const table = (this.tables[this.name] ??= []);
    let hit: Row[];
    if (this.action.kind === "insert") {
      hit = [];
      for (const v of this.action.rows!) {
        const together = UNIQUE_TOGETHER[this.name];
        if (together && table.some((r) => together.every((k) => v[k] != null && r[k] === v[k]))) {
          if (this.action.ignore) continue;
          return { data: null, error: { message: "duplicate key", code: "23505" }, count: 0 };
        }
        if ((UNIQUE[this.name] ?? []).some((k) => v[k] != null && table.some((r) => r[k] === v[k]))) {
          if (this.action.merge) for (const k of UNIQUE[this.name]) table.filter((r) => r[k] === v[k]).forEach((r) => Object.assign(r, v));
          if (this.action.ignore) continue;
          return { data: null, error: { message: "duplicate key", code: "23505" }, count: 0 };
        }
        const row = { id: crypto.randomUUID(), created_at: new Date().toISOString(), ...DEFAULTS[this.name], ...v };
        table.push(row);
        hit.push(row);
      }
    } else {
      hit = table.filter((r) => this.filters.every((f) => f(r)));
      if (this.action.kind === "update") hit.forEach((r) => Object.assign(r, this.action.rows![0]));
      if (this.action.kind === "delete") this.tables[this.name] = table.filter((r) => !hit.includes(r));
    }
    for (const { key, up } of [...this.sorts].reverse()) hit = [...hit].sort((a, b) => (String(a[key] ?? "") < String(b[key] ?? "") ? -1 : 1) * (up ? 1 : -1));
    hit = hit.slice(this.skip, this.skip + this.max).map((r) => ({ ...r }));
    if (this.one === "single" && hit.length !== 1) return { data: null, error: { message: `expected one ${this.name}, got ${hit.length}` }, count: 0 };
    return { data: this.one ? (hit[0] ?? null) : hit, error: null, count: hit.length };
  }
  then(ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) { return Promise.resolve().then(() => this.run()).then(ok, bad); }
}

type Rpc = (name: string, args: Row) => unknown;
export function testDb(tables: Tables, rpc: Rpc = () => null): { db: SupabaseClient; tables: Tables } {
  const db = { from: (name: string) => new Query(tables, name), rpc: async (name: string, args: Row) => ({ data: rpc(name, args), error: null }) };
  return { db: db as unknown as SupabaseClient, tables };
}
