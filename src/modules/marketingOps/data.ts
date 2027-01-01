// Reads for the Marketing screens. Everything here is staff-only by RLS, so
// a client login gets nothing back even if a page forgot to check.
import { listStatusReasons } from "@/modules/opportunities/data";
import type { StatusReason } from "@/modules/opportunities/status";
import type { SupabaseClient } from "@supabase/supabase-js";
import { listAdNames } from "./nameStore";
import type { MarketingLead, MarketingReport } from "./types";

export type Range = { from: string | null; to: string };

export async function getReport(supabase: SupabaseClient, range: Range, timeZone: string): Promise<MarketingReport> {
  const [{ data, error }, names] = await Promise.all([supabase.rpc("fn_marketing_report", { p_from: range.from, p_to: range.to, p_time_zone: timeZone }), listAdNames(supabase)]);
  if (error) throw error;
  return { ...(data as MarketingReport), names };
}

export async function listLeads(supabase: SupabaseClient, range: Range, timeZone: string): Promise<MarketingLead[]> {
  const { data, error } = await supabase.rpc("fn_marketing_leads", { p_from: range.from, p_to: range.to, p_time_zone: timeZone });
  if (error) throw error;
  return data as MarketingLead[];
}

export async function getLead(supabase: SupabaseClient, id: string): Promise<MarketingLead | null> {
  const { data, error } = await supabase.rpc("fn_marketing_leads", { p_from: null, p_to: "2000-01-01", p_time_zone: "UTC", p_lead: id });
  if (error) throw error;
  return (data as MarketingLead[])[0] ?? null;
}

export type Answer = { number: number; question: string; answer: string; /** 0 to 3, or null when it doesn't apply. */ value: number | null };

/** The free assessment's questions in the order they were asked, with the answer chosen. */
export async function listAnswers(supabase: SupabaseClient, assessmentId: string): Promise<Answer[]> {
  const { data, error } = await supabase
    .from("assessment_answers")
    .select("question_text_snapshot, answer_options_snapshot, answer_value, is_not_applicable, question:assessment_questions(sort_order, category:assessment_categories(sort_order))")
    .eq("assessment_id", assessmentId);
  if (error) throw error;
  type Row = {
    question_text_snapshot: string;
    answer_options_snapshot: { value: number; label: string }[] | null;
    answer_value: string | number | null;
    is_not_applicable: boolean;
    question: { sort_order: number; category: { sort_order: number } | null } | null;
  };
  const order = (r: Row) => (r.question?.category?.sort_order ?? 999) * 1000 + (r.question?.sort_order ?? 0);
  return ((data ?? []) as unknown as Row[])
    .sort((a, b) => order(a) - order(b))
    .map((r, i) => ({
      number: i + 1,
      question: r.question_text_snapshot,
      answer: r.is_not_applicable ? "Doesn't apply to their business" : (r.answer_options_snapshot?.find((o) => String(o.value) === String(r.answer_value))?.label ?? "Not recorded"),
      value: r.is_not_applicable || r.answer_value === null ? null : Number(r.answer_value),
    }));
}

export type Flag = { id: string; rule: string; title: string; detail: string; opened_at: string; lead_id: string | null };

export async function listOpenFlags(supabase: SupabaseClient): Promise<Flag[]> {
  const { data, error } = await supabase.from("marketing_flags").select("id, rule, title, detail, opened_at, lead_id").is("cleared_at", null).order("opened_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Flag[];
}

export type SyncState = { lastSuccessAt: string | null; lastError: string | null; lastErrorAt: string | null };

export async function getSyncState(supabase: SupabaseClient): Promise<SyncState> {
  const last = (status: string) => supabase.from("meta_sync_runs").select("finished_at, error").eq("status", status).order("started_at", { ascending: false }).limit(1).maybeSingle();
  const [ok, bad] = await Promise.all([last("success"), last("error")]);
  if (ok.error) throw ok.error;
  if (bad.error) throw bad.error;
  const lastSuccessAt = (ok.data?.finished_at as string) ?? null;
  const failedSince = bad.data && (!lastSuccessAt || (bad.data.finished_at as string) > lastSuccessAt);
  return { lastSuccessAt, lastError: failedSince ? (bad.data!.error as string) : null, lastErrorAt: failedSince ? (bad.data!.finished_at as string) : null };
}

/** Why any of these leads is Lost, disqualified, in Nurture or waiting for review, by pipeline record. */
export function listLeadReasons(supabase: SupabaseClient, leads: MarketingLead[]): Promise<Map<string, StatusReason>> {
  const inPipeline = leads.filter((l): l is MarketingLead & { opportunityId: string } => Boolean(l.opportunityId));
  return listStatusReasons(
    supabase,
    inPipeline.map((l) => ({ id: l.opportunityId, stage: l.stage, lost_reason: l.lostReason })),
    new Map(inPipeline.flatMap((l) => (l.reviewReason ? [[l.opportunityId, { reason: l.reviewReason, at: l.createdAt }] as const] : [])))
  );
}
