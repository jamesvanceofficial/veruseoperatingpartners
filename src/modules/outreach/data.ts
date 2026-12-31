// Reads for Marketing > Outreach. Staff only by RLS as well as by the page.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImportSummary } from "./importer";
import type { Campaign, Enrollment, Message, Prospect } from "./types";

export type NamedList = { id: string; name: string };
export async function listLists(db: SupabaseClient): Promise<NamedList[]> {
  const { data, error } = await db.from("outreach_lists").select("id, name").order("name");
  if (error) throw error;
  return (data ?? []) as NamedList[];
}

export async function listTags(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from("outreach_prospects").select("tags").neq("tags", "{}").limit(1000);
  if (error) throw error;
  return [...new Set((data ?? []).flatMap((r) => r.tags as string[]))].sort();
}

export const STATES = [
  { key: "open", label: "Nothing back yet" },
  { key: "replied", label: "Replied" },
  { key: "opted_in", label: "Opted in" },
  { key: "stopped", label: "Unsubscribed, bounced or spam" },
] as const;
export type ProspectFilters = { q: string; list: string; tag: string; campaign: string; state: string; page: number };
export const PER_PAGE = 50;

export type ProspectRow = Prospect & { campaign: string | null };
export async function listProspects(db: SupabaseClient, f: ProspectFilters, campaigns: Campaign[]): Promise<{ rows: ProspectRow[]; total: number }> {
  let q = db.from("outreach_prospects").select(`*, outreach_enrollments${f.campaign ? "!inner" : ""}(campaign_id, status)` as "*", { count: "exact" });
  if (f.campaign) q = q.eq("outreach_enrollments.campaign_id", f.campaign);
  if (f.list) q = q.eq("list_id", f.list);
  if (f.tag) q = q.contains("tags", [f.tag]);
  // These have a meaning in the filter's own language, so they can't be searched for.
  const words = f.q.replace(/[,()"\\%*:]/g, " ").trim();
  if (words) q = q.or(["email", "first_name", "last_name", "company", "city"].map((c) => `${c}.ilike.%${words}%`).join(","));
  if (f.state === "replied") q = q.not("replied_at", "is", null);
  if (f.state === "opted_in") q = q.not("opted_in_at", "is", null);
  if (f.state === "stopped") q = q.or("unsubscribed_at.not.is.null,bounced_at.not.is.null,complained_at.not.is.null");
  if (f.state === "open") for (const c of ["replied_at", "opted_in_at", "unsubscribed_at", "bounced_at", "complained_at"]) q = q.is(c, null);
  const { data, error, count } = await q.order("created_at", { ascending: false }).order("id").range((f.page - 1) * PER_PAGE, f.page * PER_PAGE - 1);
  if (error) throw error;
  const names = new Map(campaigns.map((c) => [c.id, c.name]));
  const rows = (data ?? []) as unknown as (Prospect & { outreach_enrollments: { campaign_id: string; status: string }[] })[];
  return { total: count ?? 0, rows: rows.map(({ outreach_enrollments: e, ...p }) => ({ ...p, campaign: names.get(e.find((x) => x.status === "active")?.campaign_id ?? "") ?? null })) };
}

export type ProspectEvent = { id: number; kind: string; detail: string | null; at: string; campaign_id: string | null };
export async function getProspectPage(db: SupabaseClient, id: string): Promise<{ prospect: Prospect; messages: Message[]; events: ProspectEvent[]; enrollments: Enrollment[] } | null> {
  const [p, m, e, n] = await Promise.all([
    db.from("outreach_prospects").select("*").eq("id", id).maybeSingle(),
    db.from("outreach_messages").select("*").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("outreach_events").select("id, kind, detail, at, campaign_id").eq("prospect_id", id).order("at", { ascending: false }),
    db.from("outreach_enrollments").select("*").eq("prospect_id", id).order("created_at", { ascending: false }),
  ]);
  for (const r of [p, m, e, n]) if (r.error) throw r.error;
  return p.data ? { prospect: p.data as Prospect, messages: (m.data ?? []) as Message[], events: (e.data ?? []) as ProspectEvent[], enrollments: (n.data ?? []) as Enrollment[] } : null;
}

export type ImportRow = Pick<ImportSummary, "id" | "total" | "kept" | "removed"> & { source: string; file_name: string | null; created_at: string; list_id: string | null };
export async function listImports(db: SupabaseClient): Promise<ImportRow[]> {
  const { data, error } = await db.from("outreach_imports").select("id, total, kept, removed, source, file_name, created_at, list_id").order("created_at", { ascending: false }).limit(10);
  if (error) throw error;
  return (data ?? []) as ImportRow[];
}
