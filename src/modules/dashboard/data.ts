import type { SupabaseClient } from "@supabase/supabase-js";
import { getAutomationSettings } from "@/modules/automation/settings";
import { zonedToUtc } from "@/modules/automation/time";
import { buildCatalog, tally } from "@/modules/marketingOps/attribution";
import { getReport, getSyncState, listOpenFlags } from "@/modules/marketingOps/data";
import { addDays, rangeOf } from "@/modules/marketingOps/period";
import { getMarketingSettings } from "@/modules/marketingOps/settings";
import { OPEN_STATUSES } from "@/modules/support/labels";
import type { PipelineStage } from "@/modules/opportunities/labels";

/** One section failing to load must not take the rest of the dashboard with it. */
export async function section<T>(name: string, work: Promise<T>): Promise<T | null> {
  try {
    return await work;
  } catch (err) {
    console.error(`[dashboard] ${name} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    return null;
  }
}

/** First and last instant of the owner's calendar day. */
export function dayBounds(day: string, timeZone: string): { from: string; to: string } {
  const start = (d: string) => {
    const [y, m, n] = d.split("-").map(Number);
    // Midnight doesn't exist on the day clocks change in a few zones; one o'clock does.
    return (zonedToUtc(y, m, n, 0, 0, timeZone) ?? zonedToUtc(y, m, n, 1, 0, timeZone))!.toISOString();
  };
  return { from: start(day), to: start(addDays(day, 1)) };
}

export type TodayCall = { id: string; title: string; at: string; orgName: string | null };

export async function getToday(supabase: SupabaseClient) {
  const { booking_time_zone: zone } = await getAutomationSettings(supabase);
  const { to: today } = rangeOf("7", zone);
  const range = { from: today, to: today };
  const bounds = dayBounds(today, zone);
  const [report, calls, tasks, flags] = await Promise.all([
    getReport(supabase, range, zone),
    supabase
      .from("meetings")
      .select("id, title, scheduled_at, organization:organizations(name)")
      .gte("scheduled_at", bounds.from)
      .lt("scheduled_at", bounds.to)
      .is("cancelled_at", null)
      .order("scheduled_at"),
    supabase.from("tasks").select("due_date").lte("due_date", today).not("status", "in", "(complete,cancelled)"),
    listOpenFlags(supabase),
  ]);
  if (calls.error) throw calls.error;
  if (tasks.error) throw tasks.error;
  const { total } = tally(report, buildCatalog(report), range);
  return {
    leads: total.leads,
    finished: total.finished,
    booked: total.booked,
    calls: (calls.data as unknown as { id: string; title: string; scheduled_at: string; organization: { name: string } | null }[]).map((m) => ({ id: m.id, title: m.title, at: m.scheduled_at, orgName: m.organization?.name ?? null })) as TodayCall[],
    tasksDue: tasks.data.filter((t) => t.due_date === today).length,
    tasksOverdue: tasks.data.filter((t) => t.due_date < today).length,
    flags,
  };
}

/** The same figures, from the same functions, as the Marketing overview at 30 days. */
export async function getMarketing30(supabase: SupabaseClient) {
  const [automation, settings, sync] = await Promise.all([getAutomationSettings(supabase), getMarketingSettings(supabase), getSyncState(supabase)]);
  const range = rangeOf("30", automation.booking_time_zone);
  const report = await getReport(supabase, range, automation.booking_time_zone);
  const catalog = buildCatalog(report);
  const { total, fromAds } = tally(report, catalog, range);
  return { total, fromAds, currency: settings.meta_currency, fromMeta: catalog.fromMeta, connected: Boolean(settings.meta_key_saved_at), sync };
}

export type StageMove = { id: string; opportunityId: string; name: string; from: PipelineStage | null; to: PipelineStage; at: string };

export async function listRecentMoves(supabase: SupabaseClient, now = new Date()): Promise<StageMove[]> {
  const { data, error } = await supabase
    .from("opportunity_stage_history")
    .select("id, opportunity_id, from_stage, to_stage, changed_at, opportunity:opportunities(name)")
    .gte("changed_at", new Date(now.getTime() - 7 * 86_400_000).toISOString())
    .order("changed_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  type Row = { id: string; opportunity_id: string; from_stage: PipelineStage | null; to_stage: PipelineStage; changed_at: string; opportunity: { name: string } | null };
  return (data as unknown as Row[]).map((r) => ({ id: r.id, opportunityId: r.opportunity_id, name: r.opportunity?.name ?? "Deleted deal", from: r.from_stage, to: r.to_stage, at: r.changed_at }));
}

export async function listOverdueTickets(supabase: SupabaseClient): Promise<{ id: string; subject: string; dueAt: string; orgName: string | null }[]> {
  const { data, error } = await supabase
    .from("support_tickets")
    .select("id, subject, response_due_at, organization:organizations(name)")
    .in("status", OPEN_STATUSES)
    .is("first_responded_at", null)
    .lt("response_due_at", new Date().toISOString())
    .order("response_due_at");
  if (error) throw error;
  return (data as unknown as { id: string; subject: string; response_due_at: string; organization: { name: string } | null }[]).map((t) => ({ id: t.id, subject: t.subject, dueAt: t.response_due_at, orgName: t.organization?.name ?? null }));
}

/** What a client login sees: its own company's work, by RLS. */
export async function getClientSummary(supabase: SupabaseClient, now = new Date()) {
  const [meetings, tasks, projects] = await Promise.all([
    supabase.from("meetings").select("id, title, scheduled_at").gte("scheduled_at", now.toISOString()).is("cancelled_at", null).order("scheduled_at").limit(5),
    supabase.from("tasks").select("id", { count: "exact", head: true }).not("status", "in", "(complete,cancelled)"),
    supabase.from("projects").select("id", { count: "exact", head: true }).not("status", "in", "(complete,cancelled)"),
  ]);
  for (const r of [meetings, tasks, projects]) if (r.error) throw r.error;
  return { meetings: meetings.data as { id: string; title: string; scheduled_at: string }[], openTasks: tasks.count ?? 0, openProjects: projects.count ?? 0 };
}
