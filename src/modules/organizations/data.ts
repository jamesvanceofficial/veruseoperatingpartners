import type { SupabaseClient } from "@supabase/supabase-js";
import type { Organization, OrganizationListRow, OrganizationOverview, Contact, StaffOption, OrgOption } from "./types";
import { mapPage, readPage, searchWords, type Paged } from "@/shared/paging";
import type { HealthStatus } from "./labels";
import { listStatusReasons, listWaiting } from "@/modules/opportunities/data";
import { mainRecord } from "@/modules/opportunities/status";
import type { PipelineStage } from "@/modules/opportunities/labels";

export type OrgFilters = { q?: string; types?: string[]; status?: string; page?: number };

// ===========================================================
// Cross-cutting lookups. Enterprise score, client health and
// stage are never stored on organizations — every one of these
// is computed here, live, from its owning table, per the Stage 5 "do not
// duplicate data" rule.
// ===========================================================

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

async function getBandLabelMap(supabase: SupabaseClient): Promise<Map<string, string>> {
  const { data, error } = await supabase.from("assessment_bands").select("id, label");
  if (error) throw error;
  const map = new Map<string, string>();
  for (const b of data ?? []) map.set(b.id, b.label);
  return map;
}

type LatestAssessment = { org_id: string; enterprise_score: number | null; band_id: string | null; completed_at: string | null };

/** Latest completed assessment per org — the only source for "enterprise score". */
async function getLatestAssessmentsByOrg(supabase: SupabaseClient, orgIds: string[]): Promise<Map<string, LatestAssessment>> {
  if (orgIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("assessments")
    .select("org_id, enterprise_score, band_id, completed_at")
    .in("org_id", orgIds)
    .eq("status", "completed")
    .order("completed_at", { ascending: false });
  if (error) throw error;
  const map = new Map<string, LatestAssessment>();
  for (const row of (data ?? []) as LatestAssessment[]) {
    if (!map.has(row.org_id)) map.set(row.org_id, row);
  }
  return map;
}

type LatestHealth = { org_id: string; status: HealthStatus; period: string };

/** Latest client_health_scores row per org — the only source for "client health". */
async function getLatestHealthByOrg(supabase: SupabaseClient, orgIds: string[]): Promise<Map<string, LatestHealth>> {
  if (orgIds.length === 0) return new Map();
  const { data, error } = await supabase
    .from("client_health_scores")
    .select("org_id, status, period")
    .in("org_id", orgIds)
    .order("period", { ascending: false });
  // Staff-only read (per Stage 3 decision) — a client role gets an empty
  // result here, not an error, so it must never block the rest of the page.
  if (error) throw error;
  const map = new Map<string, LatestHealth>();
  for (const row of (data ?? []) as LatestHealth[]) {
    if (!map.has(row.org_id)) map.set(row.org_id, row);
  }
  return map;
}

// ===========================================================
// Organizations
// ===========================================================

type RawOrg = { id: string; name: string; type: OrganizationListRow["type"]; status: OrganizationListRow["status"]; is_demo: boolean; industry: string | null; assigned_owner: string | null };
export async function listOrganizations(supabase: SupabaseClient, filters: OrgFilters): Promise<Paged<OrganizationListRow>> {
  const words = searchWords(filters.q);
  const found = await readPage<RawOrg>(() => {
    let query = supabase.from("organizations").select("id, name, type, status, is_demo, industry, assigned_owner", { count: "exact" }).order("name", { ascending: true }).order("id");
    if (words) query = query.ilike("name", `%${words}%`);
    if (filters.types?.length) query = query.in("type", filters.types);
    // Inactive companies stay out of sight unless asked for.
    if (filters.status !== "all") query = query.eq("status", filters.status || "active");
    return query;
  }, filters.page);
  const orgs = found.rows;

  const orgIds = orgs.map((o) => o.id as string);
  const ownerIds = [...new Set(orgs.map((o) => o.assigned_owner as string | null).filter((v): v is string => Boolean(v)))];

  const [ownerMap, assessmentMap, healthMap, records, waiting, bandMap] = await Promise.all([
    getProfileNameMap(supabase, ownerIds),
    getLatestAssessmentsByOrg(supabase, orgIds),
    getLatestHealthByOrg(supabase, orgIds),
    supabase.from("opportunities").select("id, org_id, stage, lost_reason, created_at").in("org_id", orgIds),
    listWaiting(supabase),
    getBandLabelMap(supabase),
  ]);
  if (records.error) throw records.error;
  const pipeline = (records.data ?? []) as { id: string; org_id: string; stage: PipelineStage; lost_reason: string | null; created_at: string }[];
  const main = new Map(orgIds.map((id) => [id, mainRecord(pipeline.filter((r) => r.org_id === id))] as const));
  const reasons = await listStatusReasons(supabase, [...main.values()].filter((r) => r !== null), waiting);

  return mapPage(found, orgs.map((o) => {
    const assessment = assessmentMap.get(o.id as string);
    return {
      id: o.id as string,
      name: o.name as string,
      status: o.status,
      isDemo: Boolean(o.is_demo),
      type: o.type,
      industry: o.industry,
      ownerName: o.assigned_owner ? (ownerMap.get(o.assigned_owner as string) ?? null) : null,
      latestScore: assessment?.enterprise_score ?? null,
      latestBand: assessment?.band_id ? (bandMap.get(assessment.band_id) ?? null) : null,
      healthStatus: healthMap.get(o.id as string)?.status ?? null,
      stage: main.get(o.id as string)?.stage ?? null,
      reason: reasons.get(main.get(o.id as string)?.id ?? "") ?? null,
    };
  }));
}

export async function getOrganizationById(supabase: SupabaseClient, id: string): Promise<Organization | null> {
  const { data, error } = await supabase.from("organizations").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return (data as Organization) ?? null;
}

export async function getOrganizationOverview(supabase: SupabaseClient, id: string): Promise<OrganizationOverview | null> {
  const org = await getOrganizationById(supabase, id);
  if (!org) return null;

  const [ownerMap, referredByMap, assessmentMap, healthMap, bandMap] = await Promise.all([
    getProfileNameMap(supabase, org.assigned_owner ? [org.assigned_owner] : []),
    getOrgNameMap(supabase, org.referred_by_org_id ? [org.referred_by_org_id] : []),
    getLatestAssessmentsByOrg(supabase, [id]),
    getLatestHealthByOrg(supabase, [id]),
    getBandLabelMap(supabase),
  ]);

  const assessment = assessmentMap.get(id);
  const health = healthMap.get(id);

  return {
    org,
    ownerName: org.assigned_owner ? (ownerMap.get(org.assigned_owner) ?? null) : null,
    referredByName: org.referred_by_org_id ? (referredByMap.get(org.referred_by_org_id) ?? null) : null,
    latestAssessment: assessment
      ? { score: assessment.enterprise_score, band: assessment.band_id ? (bandMap.get(assessment.band_id) ?? null) : null, completedAt: assessment.completed_at }
      : null,
    healthStatus: health?.status ?? null,
    healthPeriod: health?.period ?? null,
  };
}

export async function listStaffProfiles(supabase: SupabaseClient): Promise<StaffOption[]> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .in("role", ["verus_admin", "verus_staff"])
    .order("full_name", { ascending: true });
  if (error) throw error;
  return (data as StaffOption[]) ?? [];
}

export async function listOrgOptions(supabase: SupabaseClient, excludeId?: string): Promise<OrgOption[]> {
  let query = supabase.from("organizations").select("id, name").order("name", { ascending: true });
  if (excludeId) query = query.neq("id", excludeId);
  const { data, error } = await query;
  if (error) throw error;
  return (data as OrgOption[]) ?? [];
}

// ===========================================================
// Contacts
// ===========================================================

// ===========================================================
// Delete preview — everything an org-delete cascades to at the DB level
// (every org-scoped table's org_id FK is ON DELETE CASCADE), surfaced with
// real counts so the confirmation never has to guess or go silent.
// ===========================================================

export type OrgDeletePreview = { items: { label: string; count: number }[]; linkedProfileCount: number };

const ORG_SCOPED_TABLES: { table: string; label: string }[] = [
  { table: "contacts", label: "contacts" },
  { table: "opportunities", label: "pipeline records (with their stage history)" },
  { table: "assessments", label: "assessments (with their answers and scores)" },
  { table: "build_packages", label: "build packages" },
  { table: "client_payments", label: "scheduled build payments" },
  { table: "client_health_scores", label: "client health score records" },
  { table: "client_sop_deliverables", label: "SOP deliverables" },
  { table: "communication_log", label: "communication log entries" },
  { table: "documents", label: "documents" },
  { table: "kpi_values", label: "KPI value records" },
  { table: "meetings", label: "meetings" },
  { table: "leads", label: "website lead records (with their automatic emails)" },
  { table: "outside_clients", label: "monthly payment records outside Stripe" },
  { table: "call_bookings", label: "online call bookings" },
  { table: "projects", label: "projects" },
  { table: "revenue_transactions", label: "revenue transactions" },
  { table: "subscriptions", label: "subscriptions" },
  { table: "support_tickets", label: "support tickets" },
  { table: "tasks", label: "tasks" },
  { table: "vendor_agreements", label: "vendor agreements" },
];

export async function getOrganizationDeletePreview(supabase: SupabaseClient, orgId: string): Promise<OrgDeletePreview> {
  const [items, vendorEventsResult, profileResult] = await Promise.all([
    Promise.all(
      ORG_SCOPED_TABLES.map(async ({ table, label }) => {
        const { count, error } = await supabase.from(table).select("*", { count: "exact", head: true }).eq("org_id", orgId);
        if (error) throw error;
        return { label, count: count ?? 0 };
      })
    ),
    // vendor_revenue_events isn't org-scoped by org_id — it's scoped by
    // source_org_id (the client that generated the commission), which can
    // differ from the vendor's own org, so it isn't in ORG_SCOPED_TABLES.
    supabase.from("vendor_revenue_events").select("*", { count: "exact", head: true }).eq("source_org_id", orgId),
    // Not deleted (profiles.org_id is ON DELETE SET NULL) — surfaced
    // separately so a client login losing its org access is never silent.
    supabase.from("profiles").select("*", { count: "exact", head: true }).eq("org_id", orgId),
  ]);
  if (vendorEventsResult.error) throw vendorEventsResult.error;
  if (profileResult.error) throw profileResult.error;

  items.push({ label: "vendor revenue events", count: vendorEventsResult.count ?? 0 });

  return { items: items.filter((i) => i.count > 0), linkedProfileCount: profileResult.count ?? 0 };
}

export async function listContacts(supabase: SupabaseClient, orgId: string): Promise<Contact[]> {
  const { data, error } = await supabase
    .from("contacts")
    .select("*")
    .eq("org_id", orgId)
    .order("is_primary", { ascending: false })
    .order("full_name", { ascending: true });
  if (error) throw error;
  return (data as Contact[]) ?? [];
}
