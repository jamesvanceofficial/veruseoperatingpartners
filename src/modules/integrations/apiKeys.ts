// Server-only. COMPASS's own API keys. The key is shown once; only its
// fingerprint is stored, so nobody can read one back, us included.
import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { perMinute } from "./limit";
import { sha256 } from "./secretBox";

export const PERMISSIONS = { read: "Read", write_records: "Write leads, prospects and stages", write_notes: "Write notes and tasks" } as const;
export type Permission = keyof typeof PERMISSIONS;
export const isPermission = (v: unknown): v is Permission => typeof v === "string" && v in PERMISSIONS;

export type ApiKeyRow = { id: string; name: string; last4: string; permissions: Permission[]; created_at: string; last_used_at: string | null; revoked_at: string | null };
export type ApiCaller = { id: string; name: string; permissions: Permission[] };

const KEY = /^vck_[A-Za-z0-9_-]{43}$/;
export const KEY_PER_MINUTE = 120;
const USED_EVERY_MS = 60_000;

export async function createApiKey(admin: SupabaseClient, name: string, permissions: Permission[], by: string): Promise<{ id: string; key: string }> {
  const key = `vck_${randomBytes(32).toString("base64url")}`;
  const { data, error } = await admin.from("api_keys").insert({ name, key_hash: sha256(key), last4: key.slice(-4), permissions, created_by: by }).select("id").single();
  if (error) throw error;
  return { id: data.id as string, key };
}

export async function listApiKeys(admin: SupabaseClient): Promise<ApiKeyRow[]> {
  const { data, error } = await admin.from("api_keys").select("id, name, last4, permissions, created_at, last_used_at, revoked_at").order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as ApiKeyRow[];
}

/** For good. Returns its name, or null if it was gone or revoked already. */
export async function revokeApiKey(admin: SupabaseClient, id: string): Promise<string | null> {
  const { data, error } = await admin.from("api_keys").update({ revoked_at: new Date().toISOString() }).eq("id", id).is("revoked_at", null).select("name").maybeSingle();
  if (error) throw error;
  return (data?.name as string) ?? null;
}

export type KeyCheck = { ok: true; caller: ApiCaller } | { ok: false; status: 401 | 429; error: string };

/** Who is calling, from the Authorization header. Looked up on every call, so a revoked key stops at once. */
export async function checkApiKey(admin: SupabaseClient, headers: Headers, now = Date.now()): Promise<KeyCheck> {
  const key = headers.get("authorization")?.match(/^Bearer\s+(\S+)\s*$/i)?.[1] ?? "";
  const refused = { ok: false, status: 401, error: "A valid API key is needed, sent as: Authorization: Bearer <key>" } as const;
  if (!KEY.test(key)) return refused;
  const { data, error } = await admin.from("api_keys").select("id, name, permissions, last_used_at, revoked_at").eq("key_hash", sha256(key)).maybeSingle();
  if (error) throw error;
  if (!data || data.revoked_at) return refused;
  if (perMinute(`key:${data.id}`, KEY_PER_MINUTE, now)) return { ok: false, status: 429, error: `Too many calls. The limit is ${KEY_PER_MINUTE} a minute per key.` };
  if (!data.last_used_at || now - Date.parse(data.last_used_at as string) > USED_EVERY_MS) await admin.from("api_keys").update({ last_used_at: new Date(now).toISOString() }).eq("id", data.id);
  return { ok: true, caller: { id: data.id as string, name: data.name as string, permissions: data.permissions as Permission[] } };
}
