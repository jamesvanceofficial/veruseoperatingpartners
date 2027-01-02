// Reads for Marketing > Outreach. Staff only by RLS as well as by the page.
import { phoneSearch } from "@/shared/phone";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage } from "@/shared/paging";
import type { Outcome } from "@/modules/callScript/script";
import type { ImportSummary } from "./importer";
import type { Campaign, Enrollment, Message, Prospect } from "./types";

export type NamedList = { id: string; name: string };
export async function listLists(db: SupabaseClient): Promise<NamedList[]> {
  const { data, error } = await db.from("outreach_lists").select("id, name").is("archived_at", null).order("name");
  if (error) throw error;
  return (data ?? []) as NamedList[];
}

export async function listTags(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from("outreach_prospects").select("tags").neq("tags", "{}");
  if (error) throw error;
  return [...new Set((data ?? []).flatMap((r) => r.tags as string[]))].sort();
}

export const STATES = [
  { key: "open", label: "Nothing back yet" },
  { key: "replied", label: "Replied" },
  { key: "opted_in", label: "Opted in" },
  { key: "stopped", label: "Unsubscribed, bounced, spam or not a fit" },
] as const;
export type ProspectFilters = { q: string; list: string; tag: string; campaign: string; state: string; page: number };

export type ProspectRow = Prospect & { campaign: string | null; /** The lists they are on. */ lists: string[] };
export async function listProspects(db: SupabaseClient, f: ProspectFilters, campaigns: Campaign[]): Promise<{ rows: ProspectRow[]; total: number }> {
  const { rows, total } = await readPage<Prospect & { outreach_enrollments: { campaign_id: string; status: string }[]; on: { list: { name: string } }[] }>(() => {
  let q = db.from("outreach_prospects").select(`*, outreach_enrollments${f.campaign ? "!inner" : ""}(campaign_id, status), on:outreach_list_members(list:outreach_lists(name))${f.list ? ", only:outreach_list_members!inner(list_id)" : ""}` as "*", { count: "exact" }).is("merged_into", null);
  if (f.campaign) q = q.eq("outreach_enrollments.campaign_id", f.campaign);
  if (f.list) q = q.eq("only.list_id", f.list);
  if (f.tag) q = q.contains("tags", [f.tag]);
  // These have a meaning in the filter's own language, so they can't be searched for.
  const words = f.q.replace(/[,()"\\%*:]/g, " ").trim();
  // However the number is typed.
  const digits = phoneSearch(f.q);
  if (words) q = q.or([...["email", "first_name", "last_name", "company", "city"].map((c) => `${c}.ilike.%${words}%`), ...(digits ? [`phone.ilike.%${digits}%`] : [])].join(","));
  if (f.state === "replied") q = q.not("replied_at", "is", null);
  if (f.state === "opted_in") q = q.not("opted_in_at", "is", null);
  if (f.state === "stopped") q = q.or("unsubscribed_at.not.is.null,bounced_at.not.is.null,complained_at.not.is.null,not_a_fit_at.not.is.null");
  if (f.state === "open") for (const c of ["replied_at", "opted_in_at", "unsubscribed_at", "bounced_at", "complained_at", "not_a_fit_at"]) q = q.is(c, null);
  return q.order("created_at", { ascending: false }).order("id");
  }, f.page);
  const names = new Map(campaigns.map((c) => [c.id, c.name]));
  return { total, rows: rows.map(({ outreach_enrollments: e, on, ...p }) => ({ ...p, lists: on.map((m) => m.list.name).sort(), campaign: names.get(e.find((x) => x.status === "active")?.campaign_id ?? "") ?? null })) };
}

export type PersonCall = { id: string; started_at: string; status: string; outcome: Outcome | null; call_back_at: string | null; seconds: number | null; breakdown: string | null };
export type ProspectEvent = { id: number; kind: string; detail: string | null; at: string; campaign_id: string | null };
export async function getProspectPage(db: SupabaseClient, id: string): Promise<{ prospect: Prospect; messages: Message[]; events: ProspectEvent[]; enrollments: Enrollment[]; lists: NamedList[]; /** Somebody else with their phone number. */ sharesPhone: Prospect | null; /** Why their number may not be called. */ callStop: "do_not_call" | "not_a_fit" | null; calls: PersonCall[] } | null> {
  const [p, m, e, n, l] = await Promise.all([
    db.from("outreach_prospects").select("*").eq("id", id).maybeSingle(),
    db.from("outreach_messages").select("*").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("outreach_events").select("id, kind, detail, at, campaign_id").eq("prospect_id", id).order("at", { ascending: false }),
    db.from("outreach_enrollments").select("*").eq("prospect_id", id).order("created_at", { ascending: false }),
    db.from("outreach_list_members").select("list_id, list:outreach_lists(id, name)").eq("prospect_id", id).order("added_at"),
  ]);
  for (const r of [p, m, e, n, l]) if (r.error) throw r.error;
  if (!p.data) return null;
  const prospect = p.data as Prospect;
  const [other, stop, calls] = await Promise.all([
    prospect.phone_of ? db.from("outreach_prospects").select("*").eq("id", prospect.phone_of).is("merged_into", null).maybeSingle() : null,
    prospect.phone ? db.from("call_stops").select("reason").eq("phone", prospect.phone).maybeSingle() : null,
    db.from("calls").select("id, started_at, status, outcome, call_back_at, seconds, breakdown").eq("prospect_id", id).order("started_at", { ascending: false }).order("id"),
  ]);
  for (const r of [other, stop, calls]) if (r?.error) throw r.error;
  return { sharesPhone: (other?.data as Prospect) ?? null, callStop: (stop?.data?.reason as "do_not_call" | "not_a_fit") ?? null, calls: (calls.data ?? []) as PersonCall[], prospect, messages: (m.data ?? []) as Message[], events: (e.data ?? []) as ProspectEvent[], enrollments: (n.data ?? []) as Enrollment[], lists: ((l.data ?? []) as unknown as { list: NamedList }[]).map((x) => x.list) };
}

export type ImportRow = Pick<ImportSummary, "id" | "total" | "kept" | "known" | "removed"> & { source: string; file_name: string | null; created_at: string; list_id: string | null };
export async function listImports(db: SupabaseClient): Promise<ImportRow[]> {
  const { data, error } = await db.from("outreach_imports").select("id, total, kept, known, removed, source, file_name, created_at, list_id").order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as ImportRow[];
}
