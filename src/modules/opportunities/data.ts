import type { SupabaseClient } from "@supabase/supabase-js";
import type { Opportunity, OpportunityListRow, OpportunityDetail, StageHistoryEntry, PipelineStats, ContactOption } from "./types";
import { PIPELINE_STAGES, type PipelineStage } from "./labels";
import { statusReason, type LastMove, type StatusReason } from "./status";

export type OpportunityFilters = { stage?: string; owner?: string; orgId?: string };

async function getProfileNameMap(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.from("profiles").select("id, full_name, email").in("id", ids);
  if (error) throw error;
  const map = new Map<string, string>();
  for (const p of data ?? []) map.set(p.id, p.full_name ?? p.email ?? "Unnamed");
  return map;
}

async function getOrgNameMap(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.from("organizations").select("id, name").in("id", ids);
  if (error) throw error;
  const map = new Map<string, string>();
  for (const o of data ?? []) map.set(o.id, o.name);
  return map;
}

async function getContactNameMap(supabase: SupabaseClient, ids: string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase.from("contacts").select("id, full_name").in("id", ids);
  if (error) throw error;
  const map = new Map<string, string>();
  for (const c of data ?? []) map.set(c.id, c.full_name);
  return map;
}

type Parked = { id: string; stage: string | null; lost_reason: string | null };
type Review = Map<string, { reason: string; at: string }>;

/** The plain reason beside every business that is Lost, Disqualified, in Nurture or waiting for review. Keyed by pipeline record. */
export async function listStatusReasons(supabase: SupabaseClient, records: Parked[], review: Review): Promise<Map<string, StatusReason>> {
  const parked = records.filter((r) => r.stage === "lost" || r.stage === "nurture");
  const ids = parked.map((r) => r.id);
  const moves: { opportunity_id: string; to_stage: string; changed_by: string | null; changed_at: string; reason: string | null; automatic: boolean | null }[] = [];
  // In parts: a few hundred IDs would make one address too long.
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from("opportunity_stage_history").select("opportunity_id, to_stage, changed_by, changed_at, reason, automatic").in("opportunity_id", ids.slice(i, i + 100)).in("to_stage", ["lost", "nurture"]).order("changed_at", { ascending: false });
    if (error) throw error;
    moves.push(...((data ?? []) as typeof moves));
  }
  const names = await getProfileNameMap(supabase, [...new Set(moves.flatMap((m) => (m.changed_by ? [m.changed_by] : [])))]);
  return new Map(
    records.flatMap((r) => {
      const m = moves.find((x) => x.opportunity_id === r.id && x.to_stage === r.stage);
      const last: LastMove | null = m ? { reason: m.reason, automatic: m.automatic, by: m.changed_by ? (names.get(m.changed_by) ?? null) : null, at: m.changed_at } : null;
      const status = statusReason(r, last, review.get(r.id));
      return status ? [[r.id, status] as const] : [];
    })
  );
}

/** Every lead that waits for a decision, by pipeline record. */
export async function listWaiting(supabase: SupabaseClient): Promise<Review> {
  const { data, error } = await supabase.from("leads").select("opportunity_id, review_reason, created_at").not("review_reason", "is", null).is("reviewed_at", null);
  if (error) throw error;
  return new Map((data ?? []).filter((l) => l.opportunity_id).map((l) => [l.opportunity_id as string, { reason: l.review_reason as string, at: l.created_at as string }]));
}

type RawOpportunity = {
  id: string;
  org_id: string;
  name: string;
  stage: PipelineStage;
  owner: string | null;
  primary_contact_id: string | null;
  expected_value: number | null;
  probability: number | null;
  next_action: string | null;
  next_action_date: string | null;
  lost_reason: string | null;
};

async function toListRows(supabase: SupabaseClient, rows: RawOpportunity[]): Promise<OpportunityListRow[]> {
  if (rows.length === 0) return [];

  const orgIds = [...new Set(rows.map((r) => r.org_id))];
  const ownerIds = [...new Set(rows.map((r) => r.owner).filter((v): v is string => Boolean(v)))];
  const contactIds = [...new Set(rows.map((r) => r.primary_contact_id).filter((v): v is string => Boolean(v)))];

  const review = await listWaiting(supabase);
  const [orgMap, ownerMap, contactMap, reasons] = await Promise.all([
    getOrgNameMap(supabase, orgIds),
    getProfileNameMap(supabase, ownerIds),
    getContactNameMap(supabase, contactIds),
    listStatusReasons(supabase, rows, review),
  ]);

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    org_id: r.org_id,
    orgName: orgMap.get(r.org_id) ?? "Unknown business",
    stage: r.stage,
    owner: r.owner,
    ownerName: r.owner ? (ownerMap.get(r.owner) ?? null) : null,
    expected_value: r.expected_value,
    probability: r.probability,
    next_action: r.next_action,
    next_action_date: r.next_action_date,
    primaryContactName: r.primary_contact_id ? (contactMap.get(r.primary_contact_id) ?? null) : null,
    needsReview: review.has(r.id),
    status: reasons.get(r.id) ?? null,
  }));
}

export async function listOpportunities(supabase: SupabaseClient, filters: OpportunityFilters = {}): Promise<OpportunityListRow[]> {
  let query = supabase
    .from("opportunities")
    .select("id, org_id, name, stage, owner, primary_contact_id, expected_value, probability, next_action, next_action_date, lost_reason")
    .order("name", { ascending: true });

  if (filters.stage) query = query.eq("stage", filters.stage);
  if (filters.owner) query = query.eq("owner", filters.owner);
  if (filters.orgId) query = query.eq("org_id", filters.orgId);

  const { data, error } = await query;
  if (error) throw error;
  return (await toListRows(supabase, (data ?? []) as RawOpportunity[])).sort((a, b) => a.orgName.localeCompare(b.orgName));
}

/** Every pipeline record of one business, whole. */
export async function listRecordsOf(supabase: SupabaseClient, orgId: string): Promise<Opportunity[]> {
  const { data, error } = await supabase.from("opportunities").select("*").eq("org_id", orgId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Opportunity[];
}

export async function getOpportunityById(supabase: SupabaseClient, id: string): Promise<Opportunity | null> {
  const { data, error } = await supabase.from("opportunities").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as Opportunity) ?? null;
}

export async function listStageHistory(supabase: SupabaseClient, opportunityId: string): Promise<StageHistoryEntry[]> {
  const { data, error } = await supabase
    .from("opportunity_stage_history")
    .select("id, from_stage, to_stage, changed_by, changed_at, reason, automatic")
    .eq("opportunity_id", opportunityId)
    .order("changed_at", { ascending: false });
  if (error) throw error;

  const rows = (data ?? []) as { id: string; from_stage: PipelineStage | null; to_stage: PipelineStage; changed_by: string | null; changed_at: string; reason: string | null; automatic: boolean | null }[];
  const changerIds = [...new Set(rows.map((r) => r.changed_by).filter((v): v is string => Boolean(v)))];
  const nameMap = await getProfileNameMap(supabase, changerIds);

  return rows.map((r) => ({
    ...r,
    changedByName: r.changed_by ? (nameMap.get(r.changed_by) ?? null) : null,
  }));
}

export async function getOpportunityDetail(supabase: SupabaseClient, id: string): Promise<OpportunityDetail | null> {
  const opportunity = await getOpportunityById(supabase, id);
  if (!opportunity) return null;

  const [orgMap, ownerMap, contactMap, stageHistory] = await Promise.all([
    getOrgNameMap(supabase, [opportunity.org_id]),
    getProfileNameMap(supabase, opportunity.owner ? [opportunity.owner] : []),
    getContactNameMap(supabase, opportunity.primary_contact_id ? [opportunity.primary_contact_id] : []),
    listStageHistory(supabase, id),
  ]);

  return {
    opportunity,
    orgName: orgMap.get(opportunity.org_id) ?? "Unknown business",
    ownerName: opportunity.owner ? (ownerMap.get(opportunity.owner) ?? null) : null,
    primaryContactName: opportunity.primary_contact_id ? (contactMap.get(opportunity.primary_contact_id) ?? null) : null,
    stageHistory,
  };
}

export async function listContactOptions(supabase: SupabaseClient, orgId: string): Promise<ContactOption[]> {
  const { data, error } = await supabase.from("contacts").select("id, full_name").eq("org_id", orgId).order("full_name", { ascending: true });
  if (error) throw error;
  return (data as ContactOption[]) ?? [];
}

/** Powers the meeting form's org-dependent "related opportunity" dropdown. */
export async function listOpportunityOptions(supabase: SupabaseClient, orgId: string): Promise<{ id: string; name: string }[]> {
  const { data, error } = await supabase.from("opportunities").select("id, name").eq("org_id", orgId).order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as { id: string; name: string }[];
}

/** Total pipeline value (everything but Lost) and a per-stage breakdown — always over the WHOLE pipeline, independent of any board/table filters. Demo companies are left out. */
export async function getPipelineStats(supabase: SupabaseClient): Promise<PipelineStats> {
  const { data, error } = await supabase.from("opportunities").select("stage, expected_value, organization:organizations!inner(is_demo)").eq("organization.is_demo", false);
  if (error) throw error;

  const byStageMap = new Map<PipelineStage, { count: number; value: number }>();
  for (const stage of PIPELINE_STAGES) byStageMap.set(stage, { count: 0, value: 0 });

  let totalValue = 0;
  for (const row of (data ?? []) as unknown as { stage: PipelineStage; expected_value: number | null }[]) {
    const bucket = byStageMap.get(row.stage);
    const value = Number(row.expected_value ?? 0);
    if (bucket) {
      bucket.count += 1;
      bucket.value += value;
    }
    if (row.stage !== "lost") totalValue += value;
  }

  return {
    totalValue,
    byStage: PIPELINE_STAGES.map((stage) => ({ stage, ...(byStageMap.get(stage) ?? { count: 0, value: 0 }) })),
  };
}

// ===========================================================
// Delete preview — stage history is cascade-deleted with the opportunity;
// assessments/build packages/communication log/meetings that reference it
// are only ever unlinked (opportunity_id -> null), never deleted, so
// they're surfaced separately.
// ===========================================================

export type OpportunityDeletePreview = { stageHistoryCount: number; linkedItems: { label: string; count: number }[] };

const OPPORTUNITY_LINKED_TABLES = [
  { table: "assessments", label: "assessments" },
  { table: "build_packages", label: "build packages" },
  { table: "communication_log", label: "communication log entries" },
  { table: "meetings", label: "meetings" },
];

export async function getOpportunityDeletePreview(supabase: SupabaseClient, opportunityId: string): Promise<OpportunityDeletePreview> {
  const [stageHistoryResult, linked] = await Promise.all([
    supabase.from("opportunity_stage_history").select("*", { count: "exact", head: true }).eq("opportunity_id", opportunityId),
    Promise.all(
      OPPORTUNITY_LINKED_TABLES.map(async ({ table, label }) => {
        const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true }).eq("opportunity_id", opportunityId);
        if (error) throw error;
        return { label, count: count ?? 0 };
      })
    ),
  ]);
  if (stageHistoryResult.error) throw stageHistoryResult.error;

  return { stageHistoryCount: stageHistoryResult.count ?? 0, linkedItems: linked.filter((l) => l.count > 0) };
}

/** Opportunities with a next action due today or earlier — excludes Lost, which has nothing left to act on. */
export async function listDueNextActions(supabase: SupabaseClient, todayIso: string): Promise<OpportunityListRow[]> {
  const { data, error } = await supabase
    .from("opportunities")
    .select("id, org_id, name, stage, owner, primary_contact_id, expected_value, probability, next_action, next_action_date, organization:organizations!inner(is_demo)")
    .eq("organization.is_demo", false)
    .not("next_action_date", "is", null)
    .lte("next_action_date", todayIso)
    .neq("stage", "lost")
    .order("next_action_date", { ascending: true });
  if (error) throw error;
  return toListRows(supabase, (data ?? []) as unknown as RawOpportunity[]);
}
