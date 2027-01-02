// Server-only. The one way prospects are added, whether from a CSV file,
// Apollo, a webhook or an API key: the same checks, the same summary.
import { resolve4, resolveMx } from "node:dns/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { countReasons, domainOf, isEmailAddress, isTestAddress, sortProspects, type Kept, type Match, type ProspectInput, type RemovedReason, type Sorted } from "./rules";
import { prospectTokens } from "./state";

export type ImportSource = "csv" | "apollo" | "webhook" | "api" | "person";
export type ImportSummary = { id: string; listId: string | null; total: number; /** New to COMPASS. */ kept: number; /** Here already: on the list now, without a second record. */ known: number; removed: Partial<Record<RemovedReason, number>>; examples: Sorted["removed"]; /** Numbers and addresses that weren't real, on people who came in all the same. */ unused: Sorted["unused"]; /** Domains whose mail server couldn't be checked just now. They were kept. */ unchecked: number };
export type MailCheck = (domain: string) => Promise<"yes" | "no" | "unknown">;

const NOT_THERE = new Set(["ENOTFOUND", "ENODATA", "NXDOMAIN"]);

/** Whether a domain can receive mail at all. Only a clear "no" from DNS counts as no. */
export const hasMailServer: MailCheck = async (domain) => {
  if (isTestAddress(`a@${domain}`)) return "yes";
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 4000).unref());
  try {
    const mx = await Promise.race([resolveMx(domain), timeout]);
    // A single empty name means "this domain takes no mail" (RFC 7505).
    return mx.some((r) => r.exchange && r.exchange !== ".") ? "yes" : "no";
  } catch (err) {
    if (!NOT_THERE.has((err as NodeJS.ErrnoException).code ?? "")) return "unknown";
  }
  try {
    // With no mail record at all, mail goes to the domain's own address.
    return (await Promise.race([resolve4(domain), timeout])).length ? "yes" : "no";
  } catch (err) {
    return NOT_THERE.has((err as NodeJS.ErrnoException).code ?? "") ? "no" : "unknown";
  }
};

/** One slow mail server must not hold up everyone: what isn't answered in this time counts as "couldn't be checked". */
const CHECK_MS = 20_000;
async function checkDomains(domains: string[], check: MailCheck): Promise<{ none: Set<string>; unknown: Set<string> }> {
  const out = { none: new Set<string>(), unknown: new Set<string>() };
  const queue = [...domains];
  const until = Date.now() + CHECK_MS;
  await Promise.all(
    Array.from({ length: 25 }, async () => {
      for (let d = queue.pop(); d; d = queue.pop()) {
        const answer = Date.now() > until ? "unknown" : await check(d);
        if (answer === "no") out.none.add(d);
        if (answer === "unknown") out.unknown.add(d);
      }
    })
  );
  return out;
}

const chunks = <T,>(list: T[], size: number): T[][] => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

export async function knownAddresses(admin: SupabaseClient, emails: string[]): Promise<Map<string, RemovedReason>> {
  const known = new Map<string, RemovedReason>();
  for (const part of chunks([...new Set(emails)], 500)) {
    const { data, error } = await admin.rpc("fn_outreach_known", { p_emails: part });
    if (error) throw error;
    for (const r of (data ?? []) as { email: string; why: RemovedReason }[]) known.set(r.email, r.why);
  }
  return known;
}

/** What COMPASS knows about each of them, by address and by number, in the same order. */
export async function matchPeople(admin: SupabaseClient, people: { email: string; phone: string | null }[]): Promise<Match[]> {
  const out: Match[] = [];
  for (const part of chunks(people, 500)) {
    const { data, error } = await admin.rpc("fn_outreach_match", { p_asked: part.map(({ email, phone }) => ({ email: isEmailAddress(email) ? email : null, phone })) });
    if (error) throw error;
    out.push(...(data as Match[]));
  }
  return out;
}

/** Who built a list. `name`: a person, a webhook or an AI connection, as people call it. */
export type Builder = { by: ImportSource | "ai"; name?: string | null; connectionId?: string; builtFor?: string | null };
export const listName = (name: string): string => name.replace(/\s+/g, " ").trim().slice(0, 80);

/** The list with this name, or a new one. */
export async function findOrMakeList(admin: SupabaseClient, name: string, builder: Builder = { by: "person" }): Promise<string> {
  const clean = listName(name);
  const find = () => admin.from("outreach_lists").select("id").eq("name", clean).is("archived_at", null).maybeSingle();
  const { data, error } = await find();
  if (error) throw error;
  if (data) return data.id as string;
  const { data: made, error: makeError } = await admin.from("outreach_lists").insert({ name: clean, built_by: builder.by, built_by_name: builder.name ?? null, connection_id: builder.connectionId ?? null, built_for: builder.builtFor ?? null }).select("id").single();
  if (makeError?.code === "23505") {
    // Made by someone else just now, or put away in the archive.
    const again = await find();
    if (again.error) throw again.error;
    if (again.data) return again.data.id as string;
    throw new ListNameError(`An archived list is already called "${clean}". Choose another name.`);
  }
  if (makeError) throw makeError;
  return made.id as string;
}
/** Safe to show as is. */
export class ListNameError extends Error {}

/** First name of a member of staff, for "built by". */
export async function staffName(admin: SupabaseClient, userId: string | null | undefined): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await admin.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  if (error) throw error;
  return (data?.full_name as string | undefined)?.trim().split(" ")[0] || null;
}

/** Puts people on a list. Someone already on it stays as they were. */
export async function joinList(admin: SupabaseClient, listId: string, people: { id: string; known: boolean }[]): Promise<void> {
  // A millionth of a second apart, so the list keeps the order they were given in.
  const start = Date.now();
  const at = (i: number) => `${new Date(start + Math.floor(i / 1000)).toISOString().slice(0, 23)}${String(i % 1000).padStart(3, "0")}Z`;
  for (const part of chunks(people.map((p, i) => ({ list_id: listId, prospect_id: p.id, was_known: p.known, added_at: at(i) })), 500)) {
    const { error } = await admin.from("outreach_list_members").upsert(part, { onConflict: "list_id,prospect_id", ignoreDuplicates: true });
    if (error) throw error;
  }
}

export type ImportAbout = { source: ImportSource | "ai"; listName: string | null; /** Instead of a name: a list that is there. */ listId?: string; tags?: string[]; fileName?: string | null; by?: string | null; /** Who an automatic list is from: a webhook, an AI connection. */ from?: { name: string; connectionId?: string } };
/** `people`: everyone who is on the list now because of this, new or known. */
export type Added = ImportSummary & { people: { id: string; email: string | null; phone: string | null; known: boolean }[]; /** Who each row turned out to be. null: refused. */ rowIds: (string | null)[] };

export async function importProspects(admin: SupabaseClient, rows: ProspectInput[], about: ImportAbout, check: MailCheck = hasMailServer): Promise<ImportSummary> {
  const r: Partial<Added> = await addPeople(admin, rows, about, check);
  delete r.people;
  delete r.rowIds;
  return r as ImportSummary;
}

const WORDS: Record<ImportSource, string> = { csv: "Imported from a CSV file", apollo: "Pulled from Apollo", webhook: "Sent by a webhook", api: "Added with an API key", person: "Added by hand" };
/** As the database keeps them. */
const asRow = (p: ProspectInput) => {
  const row: Record<string, unknown> = { ...p, email: p.email || null };
  delete row.bad_phone;
  return row;
};
type Saved = { id: string; email: string | null; phone: string | null };

/**
 * Someone we already have is matched by email, or else by phone number, and joins the list; what we didn't know about
 * them is filled in, and nothing on file is replaced. When the two point at different people, the address decides, and the
 * other one is noted on the record for a person to sort out.
 */
export async function addPeople(admin: SupabaseClient, rows: ProspectInput[], about: ImportAbout, check: MailCheck = hasMailServer): Promise<Added> {
  const matches = await matchPeople(admin, rows);
  // Only addresses that would otherwise stay are worth asking DNS about.
  const domains = await checkDomains([...new Set(rows.filter((r, i) => isEmailAddress(r.email) && !matches[i]?.email_why).map((r) => domainOf(r.email)))], check);
  const { kept, rows: ended, removed, unused } = sortProspects(rows, matches, domains.none);
  const [here, fresh] = [kept.filter((k) => k.id), kept.filter((k) => !k.id)];

  const byPerson = about.source === "csv" || about.source === "apollo" || about.source === "person";
  const listId = about.listId ?? (about.listName ? await findOrMakeList(admin, about.listName, { by: about.source, name: about.from?.name ?? (byPerson ? await staffName(admin, about.by) : null), connectionId: about.from?.connectionId }) : null);
  let batchId: string | null = null;
  if (about.source !== "ai") {
    const { data: batch, error } = await admin
      .from("outreach_imports")
      .insert({ list_id: listId, source: about.source, file_name: about.fileName?.slice(0, 200) ?? null, total: rows.length, kept: fresh.length, known: here.length, removed: countReasons(removed), examples: removed, created_by: about.by ?? null })
      .select("id")
      .single();
    if (error) throw error;
    batchId = batch.id as string;
  }

  const people: Added["people"] = [];
  const settle = (k: Kept, p: Saved, known: boolean) => {
    k.id = p.id;
    people.push({ id: p.id, email: p.email, phone: p.phone, known });
  };
  // Somebody is there once: by their address, or by their number when that is all we have.
  for (const key of ["email", "phone"] as const) {
    for (const part of chunks(fresh.filter((k) => (key === "email") === Boolean(k.person.email)), 200)) {
      const { data, error: addError } = await admin
        .from("outreach_prospects")
        .upsert(part.map((k) => ({ ...asRow(k.person), tags: about.tags ?? [], import_id: batchId, connection_id: about.from?.connectionId ?? null, ...prospectTokens() })), { onConflict: key === "email" ? "email" : "solo_phone", ignoreDuplicates: true })
        .select("id, email, phone");
      if (addError) throw addError;
      const saved = new Map(((data ?? []) as Saved[]).map((p) => [p[key], p]));
      for (const k of part) if (saved.has(k.person[key])) settle(k, saved.get(k.person[key])!, false);
      if (data?.length) {
        const detail = about.source === "ai" ? `Added by ${about.from?.name ?? "an AI"}` : WORDS[about.source];
        const { error: eventError } = await admin.from("outreach_events").insert(data.map((p) => ({ prospect_id: p.id, kind: "added", detail })));
        if (eventError) throw eventError;
      }
      // Added by someone else in the meantime.
      const late = part.filter((k) => !k.id);
      if (!late.length) continue;
      const { data: found, error: findError } = await admin.from("outreach_prospects").select("id, email, phone").in(key, late.map((k) => k.person[key])).is("merged_into", null).order("created_at").order("id");
      if (findError) throw findError;
      for (const k of late) k.id = (found as Saved[]).find((p) => p[key] === k.person[key])?.id ?? null;
    }
  }
  const added = people.length;
  const isNew = new Set(people.map((p) => p.id));
  const matched = kept.filter((k) => k.id && !isNew.has(k.id));
  for (const part of chunks(matched, 200)) {
    const { error: fillError } = await admin.rpc("fn_outreach_fill", { p_people: part.map((k) => ({ ...asRow(k.person), id: k.id })) });
    if (fillError) throw fillError;
    const { data, error: findError } = await admin.from("outreach_prospects").select("id, email, phone").in("id", part.map((k) => k.id));
    if (findError) throw findError;
    for (const p of (data ?? []) as Saved[]) people.push({ ...p, known: true });
  }
  await noteClashes(admin, kept);
  const place = new Map(ended.flatMap((k, i) => (k?.id ? [[k.id, i] as const] : [])).reverse());
  people.sort((a, b) => place.get(a.id)! - place.get(b.id)!);
  if (listId) await joinList(admin, listId, people);
  if (batchId && added !== fresh.length) await admin.from("outreach_imports").update({ kept: added, known: matched.length }).eq("id", batchId);
  return {
    id: batchId ?? "", listId, total: rows.length, kept: added, known: matched.length, removed: countReasons(removed), examples: removed, unused,
    unchecked: fresh.filter((k) => k.person.email && domains.unknown.has(domainOf(k.person.email))).length, people, rowIds: ended.map((k) => k?.id ?? null),
  };
}

/** "Phone number also belongs to ...": for a person at VERUS to sort out. */
async function noteClashes(admin: SupabaseClient, kept: Kept[]): Promise<void> {
  const byOther = new Map<string, string[]>();
  for (const k of kept) {
    const other = typeof k.clash === "string" ? k.clash : k.clash?.id;
    if (k.id && other && other !== k.id) byOther.set(other, [...(byOther.get(other) ?? []), k.id]);
  }
  for (const [other, ids] of byOther)
    for (const part of chunks(ids, 200)) {
      const { error } = await admin.from("outreach_prospects").update({ phone_of: other }).in("id", part);
      if (error) throw error;
    }
}
