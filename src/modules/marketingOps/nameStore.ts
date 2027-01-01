// Server-only. Reading and changing the names of campaigns, ad sets and ads.
import type { SupabaseClient } from "@supabase/supabase-js";
import { nameFinder, type AdName, type AdNameKind, type FindName } from "./names";

export async function listAdNames(db: SupabaseClient): Promise<AdName[]> {
  const [names, outreach] = await Promise.all([db.from("ad_names").select("key, kind, tag, name"), db.from("outreach_campaigns").select("id, slug, name")]);
  if (names.error) throw names.error;
  if (outreach.error) throw outreach.error;
  return [...(names.data as AdName[]), ...(outreach.data ?? []).map((c) => ({ key: c.slug as string, kind: "outreach" as const, tag: null, name: c.name as string }))];
}
export const getNameFinder = async (db: SupabaseClient): Promise<FindName> => nameFinder(await listAdNames(db));

/** A name typed by a person. Nothing else overwrites it. */
export async function renameAd(admin: SupabaseClient, kind: AdNameKind, code: string, name: string, userId: string): Promise<void> {
  const typed = { name, source: "typed", updated_at: new Date().toISOString(), updated_by: userId };
  const { data: byKey, error } = await admin.from("ad_names").update(typed).eq("key", code).eq("kind", kind).select("key");
  if (error) throw error;
  if (byKey?.length) return;
  if (kind === "campaign") {
    const { data: byTag, error: tagError } = await admin.from("ad_names").update(typed).eq("tag", code).eq("kind", kind).select("key");
    if (tagError) throw tagError;
    if (byTag?.length) return;
  }
  const { error: addError } = await admin.from("ad_names").insert({ key: code, kind, ...typed });
  if (addError) throw addError;
}
