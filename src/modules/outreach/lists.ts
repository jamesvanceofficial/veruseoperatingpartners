// Server-only. Stage 76: lists of prospects. Someone is stored once and can be on any number of lists.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage, searchWords, type Paged } from "@/shared/paging";
import { OutreachError } from "./campaigns";
import { joinList, listName } from "./importer";
import type { Prospect } from "./types";

export const LIST_STATUS = { new: "New", reviewed: "Reviewed", in_campaign: "In a campaign", archived: "Archived" } as const;
export type ListStatus = keyof typeof LIST_STATUS;
export type OutreachList = {
  id: string; name: string; /** James, An import, Apollo, or the AI's name. */ builder: string; built_by: string; built_for: string | null; connection_id: string | null;
  created_at: string; ai_added_at: string | null; reviewed_at: string | null; archived_at: string | null; merged_into: string | null;
  people: number; known: number; new: number; with_email: number; with_phone: number; /** Unsubscribed, bounced or marked do not contact. */ blocked: number; needs_review: boolean; status: ListStatus;
};
const COLUMNS = "id, name, builder, built_by, built_for, connection_id, created_at, ai_added_at, reviewed_at, archived_at, merged_into, people, known, new, with_email, with_phone, blocked, needs_review, status";

export function listOutreachLists(db: SupabaseClient, f: { q?: string; status?: string; page?: number }): Promise<Paged<OutreachList>> {
  return readPage<OutreachList>(() => {
    let q = db.from("v_outreach_lists").select(COLUMNS, { count: "exact" });
    // The archive is out of the way until someone asks for it.
    q = f.status && f.status in LIST_STATUS ? q.eq("status", f.status) : q.neq("status", "archived");
    const words = searchWords(f.q);
    if (words) q = q.ilike("search", `%${words}%`);
    return q.order("created_at", { ascending: false }).order("id");
  }, f.page ?? 1);
}

export async function getList(db: SupabaseClient, id: string): Promise<OutreachList | null> {
  const { data, error } = await db.from("v_outreach_lists").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data as OutreachList | null;
}

export type ListPerson = Omit<Prospect, "tags" | "link_token" | "stop_token" | "lead_id" | "created_at"> & { list_id: string; added_at: string; was_known: boolean; blocked: boolean };
const PERSON = "id, list_id, added_at, was_known, email, first_name, last_name, title, company, phone, industry, employee_count, team_size, city, state, website, linkedin, facebook, found_at, why_fit, extra, notes, connection_id, replied_at, opted_in_at, unsubscribed_at, bounced_at, complained_at, blocked";
export const PEOPLE_FILTERS = { new: "New to COMPASS", known: "Already known", phone: "Has a phone number", blocked: "Can't be contacted", open: "Can be contacted" } as const;

/** One page of a list's people, or every one of them when no page is given. */
export function listPeople(db: SupabaseClient, listId: string, f: { q?: string; show?: string; page?: number }): Promise<Paged<ListPerson>> {
  return readPage<ListPerson>(() => {
    let q = db.from("v_list_people").select(PERSON, { count: "exact" }).eq("list_id", listId);
    if (f.show === "new" || f.show === "known") q = q.eq("was_known", f.show === "known");
    if (f.show === "phone") q = q.not("phone", "is", null);
    if (f.show === "blocked" || f.show === "open") q = q.eq("blocked", f.show === "blocked");
    const words = searchWords(f.q);
    if (words) q = q.ilike("search", `%${words}%`);
    return q.order("added_at", { ascending: false }).order("id");
  }, f.page);
}

export type ListSummary = { types: { name: string; n: number }[]; states: { name: string; n: number }[]; sample: ListPerson[] };
export async function summarize(db: SupabaseClient, listId: string): Promise<ListSummary> {
  const [{ data, error }, people] = await Promise.all([db.rpc("fn_list_summary", { p_list: listId }), listPeople(db, listId, { page: 1 })]);
  if (error) throw error;
  return { ...(data as Omit<ListSummary, "sample">), sample: people.rows.slice(0, 10) };
}

const GONE = "That list is no longer there. Reload the page.";
async function change(admin: SupabaseClient, id: string, to: Record<string, unknown>): Promise<void> {
  const { data, error } = await admin.from("outreach_lists").update(to).eq("id", id).select("id");
  if (error?.code === "23505") throw new OutreachError("Another list has that name already. Choose another one.");
  if (error) throw error;
  if (!data?.length) throw new OutreachError(GONE);
}

export async function renameList(admin: SupabaseClient, id: string, to: { name?: string; builtFor?: string }): Promise<void> {
  const name = to.name === undefined ? undefined : listName(to.name);
  if (name === "") throw new OutreachError("The list needs a name.");
  await change(admin, id, { ...(name === undefined ? {} : { name }), ...(to.builtFor === undefined ? {} : { built_for: to.builtFor.replace(/\s+/g, " ").trim().slice(0, 300) || null }) });
}

/** `seenUpTo`: what the screen showed. People an AI added after that still wait for a look. */
export const markReviewed = (admin: SupabaseClient, id: string, seenUpTo: string | null): Promise<void> => change(admin, id, { reviewed_at: seenUpTo ?? new Date().toISOString() });
export const setArchived = (admin: SupabaseClient, id: string, archived: boolean): Promise<void> => change(admin, id, { archived_at: archived ? new Date().toISOString() : null, merged_into: null });

/** Takes people off this list. They stay in COMPASS, on their other lists and in their campaign. */
export async function removeFromList(admin: SupabaseClient, id: string, people: string[]): Promise<number> {
  const { data, error } = await admin.from("outreach_list_members").delete().eq("list_id", id).in("prospect_id", people).select("prospect_id");
  if (error) throw error;
  return data?.length ?? 0;
}

/** Everyone joins the other list, with the results so far. This one is put in the archive, empty. */
export async function mergeLists(admin: SupabaseClient, from: string, into: string): Promise<{ added: number }> {
  if (from === into) throw new OutreachError("Choose another list to merge it into.");
  const [a, b] = await Promise.all([getList(admin, from), getList(admin, into)]);
  if (!a || !b) throw new OutreachError(GONE);
  if (a.archived_at || b.archived_at) throw new OutreachError("One of them is archived. Bring it back first.");
  const { data, error } = await admin.rpc("fn_list_merge", { p_from: from, p_into: into });
  if (error) throw error;
  return { added: Number(data) };
}

/** Puts people COMPASS has already on a list. */
export const addKnown = (admin: SupabaseClient, listId: string, ids: string[]): Promise<void> => joinList(admin, listId, ids.map((id) => ({ id, known: true })));

/** The rows of the exported file. */
export function exportRows(people: ListPerson[]): (string | number | null)[][] {
  const head = ["First name", "Last name", "Job title", "Business name", "Email", "Phone", "Business type", "Team size", "City", "State", "Website", "LinkedIn", "Facebook page", "Where they were found", "Why they fit", "Already known", "Can be contacted", "Other details"];
  return [head, ...people.map((p) => [p.first_name, p.last_name, p.title, p.company, p.email, p.phone, p.industry, p.team_size ?? (p.employee_count === null ? null : String(p.employee_count)), p.city, p.state, p.website, p.linkedin, p.facebook, p.found_at, p.why_fit, p.was_known ? "Yes" : "No", p.blocked ? "No" : "Yes", Object.entries(p.extra).map(([k, v]) => `${k}: ${v}`).join("; ") || null])];
}
