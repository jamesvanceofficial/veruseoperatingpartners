// Server-only. The one way prospects are added, whether from a CSV file,
// Apollo, a webhook or an API key: the same checks, the same summary.
import { resolve4, resolveMx } from "node:dns/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { countReasons, domainOf, isEmailAddress, isTestAddress, sortProspects, type ProspectInput, type RemovedReason, type Sorted } from "./rules";
import { prospectTokens } from "./state";

export type ImportSource = "csv" | "apollo" | "webhook" | "api";
export type ImportSummary = { id: string; listId: string | null; total: number; /** New to COMPASS. */ kept: number; /** Here already: on the list now, without a second record. */ known: number; removed: Partial<Record<RemovedReason, number>>; examples: Sorted["removed"]; /** Domains whose mail server couldn't be checked just now. They were kept. */ unchecked: number };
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

/** Who built a list. `name`: a person, a webhook or an AI connection, as people call it. */
export type Builder = { by: "person" | ImportSource | "ai"; name?: string | null; connectionId?: string; builtFor?: string | null };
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
  for (const part of chunks(people, 500)) {
    const { error } = await admin.from("outreach_list_members").upsert(part.map((p) => ({ list_id: listId, prospect_id: p.id, was_known: p.known })), { onConflict: "list_id,prospect_id", ignoreDuplicates: true });
    if (error) throw error;
  }
}

export type ImportAbout = { source: ImportSource | "ai"; listName: string | null; /** Instead of a name: a list that is there. */ listId?: string; tags?: string[]; fileName?: string | null; by?: string | null; /** Who an automatic list is from: a webhook, an AI connection. */ from?: { name: string; connectionId?: string } };
/** `people`: everyone who is on the list now because of this, new or known. */
export type Added = ImportSummary & { people: { id: string; email: string; known: boolean }[] };

export async function importProspects(admin: SupabaseClient, rows: ProspectInput[], about: ImportAbout, check: MailCheck = hasMailServer): Promise<ImportSummary> {
  const r: Partial<Added> = await addPeople(admin, rows, about, check);
  delete r.people;
  return r as ImportSummary;
}

/** Someone we already have is matched by email and joins the list; what we didn't know about them is filled in, and nothing on file is replaced. */
export async function addPeople(admin: SupabaseClient, rows: ProspectInput[], about: ImportAbout, check: MailCheck = hasMailServer): Promise<Added> {
  const addresses = rows.map((r) => r.email).filter(isEmailAddress);
  const known = await knownAddresses(admin, addresses);
  // Only addresses that would otherwise stay are worth asking DNS about.
  const domains = await checkDomains([...new Set(addresses.filter((e) => !known.has(e)).map(domainOf))], check);
  const { kept, removed } = sortProspects(rows, new Map([...known].filter(([, why]) => why !== "prospect")), domains.none);
  const isHere = (p: ProspectInput) => known.has(p.email);
  const [here, fresh] = [kept.filter(isHere), kept.filter((p) => !isHere(p))];

  const byPerson = about.source === "csv" || about.source === "apollo";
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
  for (const part of chunks(fresh, 200)) {
    const { data, error: addError } = await admin
      .from("outreach_prospects")
      .upsert(part.map((p) => ({ ...p, tags: about.tags ?? [], import_id: batchId, connection_id: about.from?.connectionId ?? null, ...prospectTokens() })), { onConflict: "email", ignoreDuplicates: true })
      .select("id, email");
    if (addError) throw addError;
    people.push(...(data ?? []).map((p) => ({ id: p.id as string, email: p.email as string, known: false })));
    if (data?.length) {
      const detail = about.source === "ai" ? `Added by ${about.from?.name ?? "an AI"}` : { csv: "Imported from a CSV file", apollo: "Pulled from Apollo", webhook: "Sent by a webhook", api: "Added with an API key" }[about.source];
      const { error: eventError } = await admin.from("outreach_events").insert(data.map((p) => ({ prospect_id: p.id, kind: "added", detail })));
      if (eventError) throw eventError;
    }
  }
  const added = people.length;
  // Everyone who was here already, and anyone someone else added in the meantime.
  const done = new Set(people.map((p) => p.email));
  const matched = kept.filter((p) => !done.has(p.email));
  for (const part of chunks(matched, 200)) {
    // An AI may say why someone we had already is on its list, and change nothing else about them.
    const fill = about.source === "ai" ? part.map(({ email, found_at, why_fit }) => ({ email, found_at, why_fit })) : part;
    const { error: fillError } = await admin.rpc("fn_outreach_fill", { p_people: fill });
    if (fillError) throw fillError;
    const { data, error: findError } = await admin.from("outreach_prospects").select("id, email").in("email", part.map((p) => p.email));
    if (findError) throw findError;
    people.push(...(data ?? []).map((p) => ({ id: p.id as string, email: p.email as string, known: true })));
  }
  if (listId) await joinList(admin, listId, people);
  if (batchId && added !== fresh.length) await admin.from("outreach_imports").update({ kept: added, known: matched.length }).eq("id", batchId);
  return { id: batchId ?? "", listId, total: rows.length, kept: added, known: matched.length, removed: countReasons(removed), examples: removed, unchecked: fresh.filter((p) => domains.unknown.has(domainOf(p.email))).length, people };
}
