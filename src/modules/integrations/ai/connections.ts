// Server-only. Stage 76: AI connections. Each has a name, one working key, a switch, limits and a log. The key itself is an
// ordinary API key (apiKeys.ts) that may build lists and nothing else.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ownerToday } from "@/shared/ownerTime";
import { readPage, type Paged } from "@/shared/paging";
import { createApiKey, type AiCaller } from "../apiKeys";
import { perMinute } from "../limit";

export type AiConnection = { id: string; name: string; active: boolean; per_minute: number; per_day: number; warm_leads: boolean; last_used_at: string | null; created_at: string; /** Of the key that works now. null: none has been made. */ key: { last4: string; created_at: string } | null; today: number };
export type AiWay = "api" | "mcp" | "post";
export const WAYS: Record<AiWay, string> = { api: "API address", mcp: "MCP address", post: "Post address" };
export type AiCall = { id: string; at: string; way: AiWay; ok: boolean; what: string; people: number | null; message: string | null; refusals: { who: string; why: string }[] };
export const LIMITS = { per_minute: { min: 1, max: 600, label: "Calls a minute" }, per_day: { min: 1, max: 100_000, label: "Calls a day" } } as const;

const COLUMNS = "id, name, active, per_minute, per_day, warm_leads, last_used_at, created_at, keys:api_keys(last4, created_at, revoked_at)";
type Raw = Omit<AiConnection, "key" | "today"> & { keys: { last4: string; created_at: string; revoked_at: string | null }[] };
const shape = ({ keys, ...c }: Raw, today: number): AiConnection => {
  const key = keys.find((k) => !k.revoked_at);
  return { ...c, key: key ? { last4: key.last4, created_at: key.created_at } : null, today };
};
async function todays(admin: SupabaseClient): Promise<Map<string, number>> {
  const { data, error } = await admin.from("ai_connection_days").select("connection_id, day, calls").eq("day", ownerToday());
  if (error) throw error;
  return new Map((data ?? []).map((d) => [d.connection_id as string, d.calls as number]));
}

export async function listAiConnections(admin: SupabaseClient): Promise<AiConnection[]> {
  const [{ data, error }, calls] = await Promise.all([admin.from("ai_connections").select(COLUMNS).order("created_at"), todays(admin)]);
  if (error) throw error;
  return ((data ?? []) as unknown as Raw[]).map((c) => shape(c, calls.get(c.id) ?? 0));
}
export async function getAiConnection(admin: SupabaseClient, id: string): Promise<AiConnection | null> {
  return (await listAiConnections(admin)).find((c) => c.id === id) ?? null;
}

/** Safe to show as is. */
export class ConnectionError extends Error {}
export const connectionName = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 60) : "");

export async function createAiConnection(admin: SupabaseClient, name: string, by: string): Promise<string> {
  if (!name) throw new ConnectionError("Give the connection a name.");
  const { data, error } = await admin.from("ai_connections").insert({ name, created_by: by }).select("id").single();
  if (error?.code === "23505") throw new ConnectionError("There already is a connection with that name.");
  if (error) throw error;
  return data.id as string;
}

/** A new key, in this one answer and never shown again. The one before it stops working at once. */
export async function makeKey(admin: SupabaseClient, c: Pick<AiConnection, "id" | "name">, by: string): Promise<string> {
  await dropKey(admin, c.id);
  return (await createApiKey(admin, c.name, ["lists"], by, c.id)).key;
}
export async function dropKey(admin: SupabaseClient, connectionId: string): Promise<void> {
  const { error } = await admin.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("connection_id", connectionId).is("revoked_at", null);
  if (error) throw error;
}

export type AiChange = Partial<Pick<AiConnection, "active" | "warm_leads" | "per_minute" | "per_day" | "name">>;
/** What was sent from the screen, checked. */
export function readChange(body: Record<string, unknown>): AiChange | string {
  const out: AiChange = {};
  for (const k of ["active", "warm_leads"] as const) if (body[k] !== undefined) {
    if (typeof body[k] !== "boolean") return "That didn't work. Reload the page.";
    out[k] = body[k];
  }
  for (const k of ["per_minute", "per_day"] as const) if (body[k] !== undefined) {
    const n = Number(body[k]);
    if (!Number.isInteger(n) || n < LIMITS[k].min || n > LIMITS[k].max) return `${LIMITS[k].label} has to be a whole number from ${LIMITS[k].min} to ${LIMITS[k].max.toLocaleString("en-US")}.`;
    out[k] = n;
  }
  if (body.name !== undefined) {
    out.name = connectionName(body.name);
    if (!out.name) return "Give the connection a name.";
  }
  return Object.keys(out).length ? out : "There is nothing to change.";
}
export async function changeAiConnection(admin: SupabaseClient, id: string, to: AiChange): Promise<void> {
  const { data, error } = await admin.from("ai_connections").update(to).eq("id", id).select("id");
  if (error?.code === "23505") throw new ConnectionError("There already is a connection with that name.");
  if (error) throw error;
  if (!data?.length) throw new ConnectionError("It's no longer there. Reload the page.");
}

/** One line in the log. Never given the key. Never fails the call it describes. */
export async function logCall(admin: SupabaseClient, connectionId: string, c: Omit<AiCall, "id" | "at" | "refusals"> & { refusals?: AiCall["refusals"] }): Promise<void> {
  const { error } = await admin.from("ai_calls").insert({ connection_id: connectionId, ...c, what: c.what.slice(0, 200), message: c.message?.slice(0, 500) ?? null, refusals: (c.refusals ?? []).slice(0, 500) });
  if (error) console.error("[ai] call not logged:", error.message);
}
export const listAiCalls = (admin: SupabaseClient, connectionId: string, page: number): Promise<Paged<AiCall>> =>
  readPage<AiCall>(() => admin.from("ai_calls").select("id, at, way, ok, what, people, message, refusals", { count: "exact" }).eq("connection_id", connectionId).order("at", { ascending: false }).order("id"), page);

export type Admitted = { ok: true; ai: AiCaller } | { ok: false; status: 401 | 403 | 429; error: string };
/** The switch and the two limits, looked up on every call, so switching it off works at once. */
export async function admitAi(admin: SupabaseClient, id: string, way: AiWay, now = Date.now()): Promise<Admitted> {
  const { data: c, error } = await admin.from("ai_connections").select("id, name, active, per_minute, per_day, warm_leads").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!c) return { ok: false, status: 401, error: "This connection is no longer there." };
  const refuse = async (status: 403 | 429, text: string, tell: boolean): Promise<Admitted> => {
    if (tell) await logCall(admin, id, { way, ok: false, what: "Was turned away", people: null, message: text });
    return { ok: false, status, error: text };
  };
  // Turned away many times in a minute is written down once.
  if (!c.active) return refuse(403, "This connection is switched off in COMPASS.", perMinute(`ai-off:${id}`, 1, now) === null);
  const over = perMinute(`ai:${id}`, c.per_minute as number, now);
  if (over) return refuse(429, `Too many calls. The limit is ${c.per_minute} a minute. Wait a minute and go on.`, over === "just now");
  const { data: calls, error: countError } = await admin.rpc("fn_ai_count", { p_connection: id, p_day: ownerToday(new Date(now)) });
  if (countError) throw countError;
  if (Number(calls) > (c.per_day as number)) return refuse(429, `Today's limit of ${c.per_day} calls is used up. Go on tomorrow.`, Number(calls) === (c.per_day as number) + 1);
  await admin.from("ai_connections").update({ last_used_at: new Date(now).toISOString() }).eq("id", id);
  return { ok: true, ai: { id, name: c.name as string, warmLeads: Boolean(c.warm_leads) } };
}
