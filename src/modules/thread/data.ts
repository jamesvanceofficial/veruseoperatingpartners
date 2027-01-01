// Server-only. One thread per business (Stage 70): calls, texts, emails, chats and notes, read
// through v_threads and v_thread_items from wherever each of them is stored.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SaidLine } from "@/modules/assistant/brain";
import { countOf, readPage, searchWords, type Paged } from "@/shared/paging";
import type { Place } from "@/modules/opportunities/path";

export type ThreadRow = {
  thread_key: string;
  org_id: string | null;
  conversation_id: string | null;
  last_at: string;
  last_kind: string;
  last_sender: string;
  last_body: string | null;
  name: string;
  contact_name: string | null;
  step: number | null;
  place: Place | null;
  needs_reply: boolean;
  assistant_on: boolean;
  taken_over: boolean;
};
export type ThreadItem = {
  id: string;
  at: string;
  kind: "call" | "text" | "email" | "chat" | "note";
  sender: "lead" | "james" | "assistant" | "automatic" | "note";
  subject: string | null;
  body: string | null;
  status: string | null;
  error: string | null;
  call_id: string | null;
};

export const VIEWS = [
  { key: "needs", label: "Needs a reply" },
  { key: "all", label: "All" },
  { key: "assistant", label: "Assistant handling" },
] as const;
export type ThreadView = (typeof VIEWS)[number]["key"];

function filtered(db: SupabaseClient, view: ThreadView, q: string | undefined, head: boolean) {
  let query = db.from("v_threads").select(head ? "thread_key" : "*", { count: "exact", head }).eq("is_demo", false);
  if (view === "needs") query = query.eq("needs_reply", true);
  if (view === "assistant") query = query.eq("assistant_on", true);
  const words = searchWords(q);
  return words ? query.ilike("search", `%${words}%`) : query;
}

export const listThreads = (db: SupabaseClient, f: { view: ThreadView; q?: string; page?: number }): Promise<Paged<ThreadRow>> =>
  readPage<ThreadRow>(() => filtered(db, f.view, f.q, false).order("last_at", { ascending: false }).order("thread_key"), f.page);

export async function countThreads(db: SupabaseClient, q?: string): Promise<Record<ThreadView, number>> {
  const counts = await Promise.all(VIEWS.map((v) => countOf(filtered(db, v.key, q, true))));
  return Object.fromEntries(VIEWS.map((v, i) => [v.key, counts[i]])) as Record<ThreadView, number>;
}

export async function getThreadRow(db: SupabaseClient, key: string): Promise<ThreadRow | null> {
  const { data, error } = await db.from("v_threads").select("*").eq("thread_key", key).maybeSingle();
  if (error) throw error;
  return data as ThreadRow | null;
}

/** Page 1 holds the newest. Each page reads oldest first, the way people read a thread. */
export async function listItems(db: SupabaseClient, key: string, page = 1): Promise<Paged<ThreadItem>> {
  const paged = await readPage<ThreadItem>(() => db.from("v_thread_items").select("id, at, kind, sender, subject, body, status, error, call_id", { count: "exact" }).eq("thread_key", key).order("at", { ascending: false }).order("id"), page);
  return { ...paged, rows: [...paged.rows].reverse() };
}

/** What was said so far, for the assistant. The latest page is more than it reads. */
export const saidSoFar = async (db: SupabaseClient, key: string): Promise<SaidLine[]> => (await listItems(db, key)).rows.filter((i) => i.status !== "failed" && (i.body || i.subject)).map((i) => ({ sender: i.sender, kind: i.kind, body: [i.subject, i.body].filter(Boolean).join(": ") }));
