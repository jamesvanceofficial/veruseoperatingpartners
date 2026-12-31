// Server-only. The one way prospects are added, whether from a CSV file,
// Apollo, a webhook or an API key: the same checks, the same summary.
import { resolve4, resolveMx } from "node:dns/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { countReasons, domainOf, isEmailAddress, isTestAddress, sortProspects, type ProspectInput, type RemovedReason, type Sorted } from "./rules";
import { prospectTokens } from "./state";

export type ImportSource = "csv" | "apollo" | "webhook" | "api";
export type ImportSummary = { id: string; total: number; kept: number; removed: Partial<Record<RemovedReason, number>>; examples: Sorted["removed"]; /** Domains whose mail server couldn't be checked just now. They were kept. */ unchecked: number };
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

async function checkDomains(domains: string[], check: MailCheck): Promise<{ none: Set<string>; unknown: Set<string> }> {
  const out = { none: new Set<string>(), unknown: new Set<string>() };
  const queue = [...domains];
  await Promise.all(
    Array.from({ length: 25 }, async () => {
      for (let d = queue.pop(); d; d = queue.pop()) {
        const answer = await check(d);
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

export async function findOrMakeList(admin: SupabaseClient, name: string): Promise<string> {
  const clean = name.replace(/\s+/g, " ").trim().slice(0, 80);
  const { data, error } = await admin.from("outreach_lists").select("id").eq("name", clean).maybeSingle();
  if (error) throw error;
  if (data) return data.id as string;
  const { data: made, error: makeError } = await admin.from("outreach_lists").insert({ name: clean }).select("id").single();
  if (makeError) throw makeError;
  return made.id as string;
}

export async function importProspects(
  admin: SupabaseClient,
  rows: ProspectInput[],
  about: { source: ImportSource; listName: string | null; tags?: string[]; fileName?: string | null; by?: string | null },
  check: MailCheck = hasMailServer
): Promise<ImportSummary> {
  const addresses = rows.map((r) => r.email).filter(isEmailAddress);
  const known = await knownAddresses(admin, addresses);
  // Only addresses that would otherwise stay are worth asking DNS about.
  const domains = await checkDomains([...new Set(addresses.filter((e) => !known.has(e)).map(domainOf))], check);
  const { kept, removed } = sortProspects(rows, known, domains.none);

  const listId = about.listName ? await findOrMakeList(admin, about.listName) : null;
  const { data: batch, error } = await admin
    .from("outreach_imports")
    .insert({ list_id: listId, source: about.source, file_name: about.fileName?.slice(0, 200) ?? null, total: rows.length, kept: kept.length, removed: countReasons(removed), examples: removed.slice(0, 500), created_by: about.by ?? null })
    .select("id")
    .single();
  if (error) throw error;

  let added = 0;
  for (const part of chunks(kept, 200)) {
    const { data, error: addError } = await admin
      .from("outreach_prospects")
      .upsert(part.map((p) => ({ ...p, tags: about.tags ?? [], list_id: listId, import_id: batch.id, ...prospectTokens() })), { onConflict: "email", ignoreDuplicates: true })
      .select("id");
    if (addError) throw addError;
    added += data?.length ?? 0;
    if (data?.length) {
      const { error: eventError } = await admin.from("outreach_events").insert(data.map((p) => ({ prospect_id: p.id, kind: "added", detail: { csv: "Imported from a CSV file", apollo: "Pulled from Apollo", webhook: "Sent by a webhook", api: "Added with an API key" }[about.source] })));
      if (eventError) throw eventError;
    }
  }
  // Someone else added the same person in the meantime.
  if (added !== kept.length) await admin.from("outreach_imports").update({ kept: added }).eq("id", batch.id);
  return { id: batch.id as string, total: rows.length, kept: added, removed: countReasons(removed), examples: removed.slice(0, 500), unchecked: kept.filter((p) => domains.unknown.has(domainOf(p.email))).length };
}
