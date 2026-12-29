// Server-only. Everything a client login reads. It uses the admin client,
// because the database refuses clients these tables outright, so every query
// here names its columns and filters by the org id from the login's own profile.
// Never add notes, values, prices of ours, or `select("*")`. What they owe for
// their own build is theirs to see (Stage 60).
import type { SupabaseClient } from "@supabase/supabase-js";
import { BUILD_TIER_INFO, SUPPORT_TIER_INFO, type BuildTier, type SupportTier } from "@/modules/assessments/buildTiers";
import { computeMRR } from "@/modules/subscriptions/mrr";
import { OPEN_STATUSES } from "@/modules/support/labels";
import { HIDDEN_MEETING_TYPES, meetingIsForClient } from "./rules";

const hidden = `(${HIDDEN_MEETING_TYPES.join(",")})`;
function rows<T>(result: { data: unknown; error: unknown }): T[] {
  if (result.error) throw result.error;
  return (result.data ?? []) as T[];
}
const doneShare = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);

export type ClientTask = { id: string; title: string; status: string; due_date: string | null; project_id: string | null };

/** Their company's tasks, minus internal ones and any that came out of a meeting they can't see. */
async function listTasks(admin: SupabaseClient, orgId: string, projectId?: string): Promise<ClientTask[]> {
  let query = admin.from("tasks").select("id, title, status, due_date, project_id").eq("org_id", orgId).eq("internal", false).neq("status", "cancelled").order("due_date", { nullsFirst: false }).order("created_at");
  if (projectId) query = query.eq("project_id", projectId);
  const [tasks, meetings] = await Promise.all([
    query,
    admin.from("meetings").select("action_items:meeting_action_items(linked_task_id)").eq("org_id", orgId).or(`opportunity_id.not.is.null,meeting_type.in.${hidden}`),
  ]);
  const fromHiddenMeetings = new Set(rows<{ action_items: { linked_task_id: string | null }[] }>(meetings).flatMap((m) => m.action_items.map((a) => a.linked_task_id)));
  return rows<ClientTask>(tasks).filter((t) => !fromHiddenMeetings.has(t.id));
}

export type ClientMeeting = { id: string; title: string; scheduled_at: string | null; cancelled_at: string | null };

export async function listClientMeetings(admin: SupabaseClient, orgId: string): Promise<ClientMeeting[]> {
  return rows<ClientMeeting>(await admin.from("meetings").select("id, title, scheduled_at, cancelled_at").eq("org_id", orgId).is("opportunity_id", null).not("meeting_type", "in", hidden).order("scheduled_at", { ascending: false, nullsFirst: false }));
}

export async function getClientMeeting(admin: SupabaseClient, orgId: string, id: string) {
  const { data, error } = await admin.from("meetings").select("id, org_id, opportunity_id, meeting_type, title, scheduled_at, cancelled_at, agenda, notes, decisions, action_items:meeting_action_items(id, description, status, due_date, task:tasks(internal))").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data || !meetingIsForClient(data as never, orgId)) return null;
  type Item = { id: string; description: string; status: string; due_date: string | null };
  const meeting = data as unknown as ClientMeeting & { agenda: string | null; notes: string | null; decisions: string | null; action_items: (Item & { task: { internal: boolean } | null })[] };
  // An action item that became an internal task is the same words, so it goes with it.
  const action_items: Item[] = meeting.action_items.filter((a) => !a.task?.internal).map(({ id: itemId, description, status, due_date }) => ({ id: itemId, description, status, due_date }));
  return { ...meeting, action_items };
}

export type ClientProject = { id: string; name: string; status: string; start_date: string | null; due_date: string | null; done: number; total: number; pct: number };

export async function listClientProjects(admin: SupabaseClient, orgId: string): Promise<ClientProject[]> {
  const [projects, tasks] = await Promise.all([
    admin.from("projects").select("id, name, status, start_date, due_date").eq("org_id", orgId).neq("status", "cancelled").order("start_date", { nullsFirst: false }).order("created_at"),
    listTasks(admin, orgId),
  ]);
  return rows<Omit<ClientProject, "done" | "total" | "pct">>(projects).map((p) => {
    const own = tasks.filter((t) => t.project_id === p.id);
    const done = own.filter((t) => t.status === "complete").length;
    return { ...p, done, total: own.length, pct: doneShare(done, own.length) };
  });
}

export async function getClientProject(admin: SupabaseClient, orgId: string, id: string) {
  const project = (await listClientProjects(admin, orgId)).find((p) => p.id === id);
  return project ? { project, tasks: await listTasks(admin, orgId, id) } : null;
}

export type ClientTicket = { id: string; subject: string; status: string; opened_at: string; response_due_at: string | null; first_responded_at: string | null };

export async function listClientTickets(admin: SupabaseClient, orgId: string): Promise<ClientTicket[]> {
  return rows<ClientTicket>(await admin.from("support_tickets").select("id, subject, status, opened_at, response_due_at, first_responded_at").eq("org_id", orgId).order("opened_at", { ascending: false }));
}

/** One ticket with its replies. Internal notes are filtered here, and refused by the database as well. */
export async function getClientTicket(admin: SupabaseClient, orgId: string, id: string) {
  const { data: ticket, error } = await admin.from("support_tickets").select("id, subject, description, status, opened_at, response_due_at, first_responded_at").eq("id", id).eq("org_id", orgId).maybeSingle();
  if (error) throw error;
  if (!ticket) return null;
  const replies = rows<{ id: string; body: string; created_at: string; author: { full_name: string | null; org_id: string | null } | null }>(
    await admin.from("support_ticket_replies").select("id, body, created_at, author:profiles(full_name, org_id)").eq("ticket_id", id).eq("is_internal", false).order("created_at")
  );
  return {
    ticket: ticket as ClientTicket & { description: string | null },
    replies: replies.map((r) => ({ id: r.id, body: r.body, created_at: r.created_at, from: r.author?.org_id === orgId ? (r.author.full_name ?? "Your team") : r.author?.full_name ? `${r.author.full_name}, VERUS` : "VERUS" })),
  };
}

export type ClientPhase = { id: string; name: string; week_start: number; week_end: number; items: { id: string; description: string; status: string }[]; done: number; pct: number };

type ClientPaymentRow = { id: string; label: string; amount: number; due_date: string | null; due_note: string | null; paid_on: string | null };

export async function getClientHome(admin: SupabaseClient, orgId: string, now = new Date()) {
  const [org, builds, meetings, tasks, tickets, subs, reports, payments] = await Promise.all([
    admin.from("organizations").select("name").eq("id", orgId).maybeSingle(),
    admin
      .from("build_packages")
      .select("id, tier, support_tier, start_date, target_completion_date, handover_date, phases:build_package_phases(id, name, phase_number, week_start, week_end, items:build_package_scope_items(id, description, status, sort_order))")
      .eq("org_id", orgId)
      .neq("status", "cancelled")
      .order("created_at", { ascending: false })
      .limit(1),
    listClientMeetings(admin, orgId),
    listTasks(admin, orgId),
    listClientTickets(admin, orgId),
    admin.from("subscriptions").select("plan_name, support_tier, status, first_billing_date, line_items:subscription_line_items(monthly_price, quantity, end_date)").eq("org_id", orgId).eq("status", "active").order("created_at", { ascending: false }).limit(1),
    admin.from("assessments").select("id").eq("org_id", orgId).eq("assessment_type", "full").eq("status", "completed").eq("pricing_released", true).order("completed_at", { ascending: false }).limit(1),
    admin.from("client_payments").select("id, label, amount, due_date, due_note, paid_on").eq("org_id", orgId).order("signed_at").order("number"),
  ]);
  if (org.error) throw org.error;

  type Item = { id: string; description: string; status: string; sort_order: number };
  type Build = { tier: BuildTier; support_tier: SupportTier | null; start_date: string | null; target_completion_date: string | null; handover_date: string | null; phases: { id: string; name: string; phase_number: number; week_start: number; week_end: number; items: Item[] }[] };
  const build = rows<Build>(builds)[0];
  const phases: ClientPhase[] = (build?.phases ?? [])
    .sort((a, b) => a.phase_number - b.phase_number)
    .map((p) => {
      const items = p.items.sort((a, b) => a.sort_order - b.sort_order);
      const done = items.filter((i) => i.status === "complete").length;
      return { id: p.id, name: p.name, week_start: p.week_start, week_end: p.week_end, items, done, pct: doneShare(done, items.length) };
    });
  const items = phases.flatMap((p) => p.items);

  type Sub = { plan_name: string; support_tier: SupportTier | null; first_billing_date: string | null; line_items: Parameters<typeof computeMRR>[0] };
  const sub = rows<Sub>(subs)[0];
  const tier = sub?.support_tier ?? build?.support_tier ?? null;
  const future = meetings.filter((m) => m.scheduled_at && !m.cancelled_at && Date.parse(m.scheduled_at) >= now.getTime());

  return {
    company: (org.data?.name as string | undefined) ?? "Your company",
    build: build ? { label: BUILD_TIER_INFO[build.tier].label, startDate: build.start_date, targetDate: build.target_completion_date, handoverDate: build.handover_date, phases, pct: doneShare(items.filter((i) => i.status === "complete").length, items.length) } : null,
    payments: rows<ClientPaymentRow>(payments).map((p) => ({ ...p, paid_source: null })),
    nextMeeting: future.at(-1) ?? null,
    tasks: tasks.filter((t) => t.status !== "complete"),
    tickets: tickets.filter((t) => (OPEN_STATUSES as string[]).includes(t.status)),
    plan: sub || tier ? { name: tier ? SUPPORT_TIER_INFO[tier].label : sub!.plan_name, responseTime: tier ? SUPPORT_TIER_INFO[tier].responseTime : null, active: Boolean(sub), monthly: sub ? computeMRR(sub.line_items) : null, firstBillingDate: sub?.first_billing_date ?? null } : null,
    reportId: rows<{ id: string }>(reports)[0]?.id ?? null,
  };
}
