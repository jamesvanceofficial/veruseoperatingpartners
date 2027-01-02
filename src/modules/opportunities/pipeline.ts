// Reads for Acquisitions > Pipeline: every business, a page at a time, from v_businesses (Stage 70).
import type { SupabaseClient } from "@supabase/supabase-js";
import { countOf, readPage, searchWords, type Paged } from "@/shared/paging";
import { STEPS, type PathStep, type Place } from "./path";

export type Business = {
  org_id: string;
  name: string;
  type: string;
  status: string;
  is_demo: boolean;
  opportunity_id: string | null;
  stage: string | null;
  lost_reason: string | null;
  path_at: string | null;
  step: PathStep | null;
  place: Place;
  lead_id: string | null;
  contact_name: string | null;
  email: string | null;
  phone: string | null;
  source: string | null;
  consent_at: string | null;
  lead_at: string | null;
  business_role: string | null;
  team_size: string | null;
  business_type: string | null;
  business_type_other: string | null;
  industry: string | null;
  score: number | null;
  /** What hurts, in their words. */
  hurts: string | null;
  /** When they started a form they never finished. */
  started_at: string | null;
  /** "From the list Roofers, Ohio, built by Muse AI" (Stage 76). */
  from_list: string | null;
  /** An AI added them as a warm lead. */
  warm: boolean;
};

export const PLACE_FILTERS = ["started", "nurture", "not_a_fit", "lost", "all"] as const;
export type PipelineFilters = { q?: string; step?: number | null; source?: string; place?: string; page?: number };

/** The same filters for the list and for every count beside it. The demo company is in neither. */
function filtered(db: SupabaseClient, f: PipelineFilters, head: boolean) {
  let q = db.from("v_businesses").select(head ? "org_id" : "*", { count: "exact", head }).not("step", "is", null).eq("is_demo", false);
  const words = searchWords(f.q);
  if (words) q = q.ilike("search", `%${words}%`);
  if (f.step) q = q.eq("step", f.step);
  if (f.source) q = q.eq("source", f.source);
  if (!f.place) q = q.in("place", ["open", "review"]);
  else if (f.place !== "all") q = q.eq("place", f.place);
  return q;
}

export const listBusinesses = (db: SupabaseClient, f: PipelineFilters): Promise<Paged<Business>> =>
  readPage<Business>(() => filtered(db, f, false).order("step").order("lead_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).order("org_id"), f.page);

/** How many businesses each step holds, whatever step is chosen now. */
export async function countSteps(db: SupabaseClient, f: PipelineFilters): Promise<Record<number, number>> {
  const counts = await Promise.all(STEPS.map(({ step }) => countOf(filtered(db, { ...f, step }, true))));
  return Object.fromEntries(STEPS.map(({ step }, i) => [step, counts[i]]));
}

export async function listSources(db: SupabaseClient): Promise<string[]> {
  const { data, error } = await db.from("v_sources").select("source").order("source");
  if (error) throw error;
  return (data ?? []).map((r) => r.source as string);
}

/** One business, as the pipeline sees it. */
export async function getBusiness(db: SupabaseClient, orgId: string): Promise<Business | null> {
  const { data, error } = await db.from("v_businesses").select("*").eq("org_id", orgId).maybeSingle();
  if (error) throw error;
  return data as Business | null;
}
