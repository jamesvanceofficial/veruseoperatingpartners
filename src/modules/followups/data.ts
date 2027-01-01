// Server-only. Follow-up plans: what the screens show and what staff change.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage, type Paged } from "@/shared/paging";
import { dueAt, stepNow, type Kind, type MessageState, type PlanStep } from "./rules";

export class FollowUpError extends Error {}

export type Plan = { id: string; key: string; name: string; description: string; on_at: string | null; send_mode: "ask" | "auto"; after_plan_id: string | null };
export type Results = { active: number; waiting: number; sent: number; replied: number; booked: number };
export type Enrollment = { id: string; plan_id: string; lead_id: string; org_id: string; status: "active" | "paused" | "finished" | "stopped"; stop_reason: string | null; outcome: string | null; starts_at: string; ended_at: string | null };
export type Message = {
  id: string; enrollment_id: string; step_id: string; org_id: string; lead_id: string; kind: Kind; state: MessageState; reason: string | null;
  subject: string | null; body: string | null; written_by: "assistant" | "template"; due_at: string; message_id: string | null; sent_at: string | null;
};

const check = <T,>({ data, error }: { data: unknown; error: unknown }): T => {
  if (error) throw error;
  return data as T;
};

export const listPlans = async (db: SupabaseClient): Promise<Plan[]> => check<Plan[]>(await db.from("followup_plans").select("id, key, name, description, on_at, send_mode, after_plan_id").order("created_at").order("after_plan_id", { nullsFirst: true }));
export const listSteps = async (db: SupabaseClient, planIds: string[]): Promise<PlanStep[]> => check<PlanStep[]>(await db.from("followup_steps").select("id, plan_id, day, kind, brief, template, removed_at").in("plan_id", planIds).is("removed_at", null).order("day").order("created_at"));

export async function planResults(db: SupabaseClient): Promise<Map<string, Results>> {
  const rows = check<(Results & { plan_id: string })[]>(await db.rpc("fn_followup_results"));
  return new Map((rows ?? []).map((r) => [r.plan_id, { active: Number(r.active), waiting: Number(r.waiting), sent: Number(r.sent), replied: Number(r.replied), booked: Number(r.booked) }]));
}

export type Waiting = Message & { business: { name: string } | null; step: { day: number; brief: string } | null };
export const listWaiting = (db: SupabaseClient, page?: number): Promise<Paged<Waiting>> =>
  readPage<Waiting>(() => db.from("followup_messages").select("*, business:organizations(name), step:followup_steps(day, brief)", { count: "exact" }).eq("state", "waiting").order("due_at").order("id"), page);

// ---------- one lead ----------

export type LeadStep = { stepId: string; day: number; kind: Kind; brief: string; at: string; state: "scheduled" | "paused" | "off" | MessageState; reason: string | null; message: Message | null };
export type LeadPlan = { plan: Plan; enrollment: Enrollment | null; steps: LeadStep[] };

/** Every plan as it stands for one lead. Without an enrollment the days are counted from `from`, when they'd start. */
export async function getLeadPlans(db: SupabaseClient, leadId: string, now = Date.now()): Promise<LeadPlan[]> {
  const plans = await listPlans(db);
  const [steps, enrollments, messages] = await Promise.all([
    db.from("followup_steps").select("id, plan_id, day, kind, brief, template, removed_at").in("plan_id", plans.map((p) => p.id)).order("day").order("created_at").then((r) => check<PlanStep[]>(r)),
    db.from("followup_enrollments").select("*").eq("lead_id", leadId).then((r) => check<Enrollment[]>(r)),
    db.from("followup_messages").select("*").eq("lead_id", leadId).then((r) => check<Message[]>(r)),
  ]);
  return plans.map((plan) => {
    const enrollment = enrollments.find((e) => e.plan_id === plan.id) ?? null;
    return {
      plan,
      enrollment,
      steps: steps.filter((s) => s.plan_id === plan.id).flatMap((s): LeadStep[] => {
        const message = enrollment ? (messages.find((m) => m.step_id === s.id && m.enrollment_id === enrollment.id) ?? null) : null;
        if (!message && (s.removed_at || !enrollment)) return [];
        const at = new Date(dueAt(enrollment!.starts_at, s.day)).toISOString();
        const common = { stepId: s.id, day: s.day, kind: s.kind, brief: s.brief, message, at: message?.sent_at ?? message?.due_at ?? at };
        if (message) return [{ ...common, state: message.state, reason: message.reason }];
        if (enrollment!.status === "stopped" || enrollment!.status === "finished") return [{ ...common, state: "skipped", reason: enrollment!.stop_reason ?? "The plan ended" }];
        if (stepNow(enrollment!.starts_at, s.day, now) === "too_late") return [{ ...common, state: "skipped", reason: "Too late to be useful" }];
        return [{ ...common, state: enrollment!.status === "paused" ? "paused" : plan.on_at ? "scheduled" : "off", reason: null }];
      }),
    };
  });
}

/** The next message each lead is due from a plan that is on, for the lists that say what happens next. */
export async function nextPlanned(db: SupabaseClient, leadIds: string[], now = Date.now()): Promise<Map<string, { label: string; at: string }>> {
  const plans = (await listPlans(db)).filter((p) => p.on_at);
  if (!plans.length || !leadIds.length) return new Map();
  const [steps, enrollments] = await Promise.all([listSteps(db, plans.map((p) => p.id)), db.from("followup_enrollments").select("*").eq("status", "active").in("plan_id", plans.map((p) => p.id)).in("lead_id", leadIds).then((r) => check<Enrollment[]>(r))]);
  const messages = enrollments.length ? check<Pick<Message, "enrollment_id" | "step_id" | "state">[]>(await db.from("followup_messages").select("id, enrollment_id, step_id, state").in("enrollment_id", enrollments.map((e) => e.id))) : [];
  const done = new Set(messages.filter((m) => m.state === "sent" || m.state === "skipped").map((m) => `${m.enrollment_id}:${m.step_id}`));
  return new Map(enrollments.flatMap((e) => {
    const next = steps.find((s) => s.plan_id === e.plan_id && !done.has(`${e.id}:${s.id}`) && stepNow(e.starts_at, s.day, now) !== "too_late");
    return next ? [[e.lead_id, { label: `Follow-up ${next.kind} on day ${next.day}`, at: new Date(dueAt(e.starts_at, next.day)).toISOString() }] as const] : [];
  }));
}

// ---------- changes by staff ----------

const one = async <T,>(admin: SupabaseClient, table: string, id: string, what: string): Promise<T> => {
  const row = check<T | null>(await admin.from(table).select("*").eq("id", id).maybeSingle());
  if (!row) throw new FollowUpError(`That ${what} is no longer there. Reload the page.`);
  return row;
};

export async function changePlan(admin: SupabaseClient, id: string, change: { on?: boolean; send_mode?: unknown }): Promise<void> {
  const plan = await one<Plan>(admin, "followup_plans", id, "plan");
  const now = new Date().toISOString();
  const set: Record<string, unknown> = { updated_at: now };
  if (typeof change.on === "boolean") set.on_at = change.on ? (plan.on_at ?? now) : null;
  if (change.send_mode !== undefined) {
    if (change.send_mode !== "ask" && change.send_mode !== "auto") throw new FollowUpError("Choose how it sends.");
    set.send_mode = change.send_mode;
  }
  check(await admin.from("followup_plans").update(set).eq("id", id));
}

export async function addStep(admin: SupabaseClient, planId: string, step: { day: number; kind: Kind; brief: string }): Promise<void> {
  await one(admin, "followup_plans", planId, "plan");
  check(await admin.from("followup_steps").insert({ plan_id: planId, ...step }));
}
/** A step whose words changed is a new message, so the old ready-made email no longer stands in for it. */
export async function changeStep(admin: SupabaseClient, id: string, step: { day: number; kind: Kind; brief: string }): Promise<void> {
  const before = await one<PlanStep>(admin, "followup_steps", id, "step");
  check(await admin.from("followup_steps").update({ ...step, ...(before.kind !== step.kind || before.brief !== step.brief ? { template: null } : {}) }).eq("id", id));
}
/** Kept for the history of those who already got it. */
export async function removeStep(admin: SupabaseClient, id: string): Promise<void> {
  check(await admin.from("followup_steps").update({ removed_at: new Date().toISOString() }).eq("id", id));
  check(await admin.from("followup_messages").update({ state: "skipped", reason: "You removed this step" }).eq("step_id", id).in("state", ["writing", "waiting", "approved"]));
}

export async function pauseLead(admin: SupabaseClient, enrollmentId: string, pause: boolean): Promise<void> {
  const e = await one<Enrollment>(admin, "followup_enrollments", enrollmentId, "plan");
  if (e.status === "stopped" || e.status === "finished") throw new FollowUpError("This plan has ended for them.");
  check(await admin.from("followup_enrollments").update({ status: pause ? "paused" : "active" }).eq("id", enrollmentId));
}

export async function skipStep(admin: SupabaseClient, enrollmentId: string, stepId: string): Promise<void> {
  const [e, s] = await Promise.all([one<Enrollment>(admin, "followup_enrollments", enrollmentId, "plan"), one<PlanStep>(admin, "followup_steps", stepId, "step")]);
  const existing = check<Message | null>(await admin.from("followup_messages").select("*").eq("enrollment_id", enrollmentId).eq("step_id", stepId).maybeSingle());
  if (existing?.state === "sent") throw new FollowUpError("That one has already gone out.");
  const skipped = { state: "skipped", reason: "You skipped it" };
  if (existing) check(await admin.from("followup_messages").update(skipped).eq("id", existing.id).neq("state", "sent"));
  else check(await admin.from("followup_messages").insert({ enrollment_id: e.id, step_id: s.id, org_id: e.org_id, lead_id: e.lead_id, kind: s.kind, due_at: new Date(dueAt(e.starts_at, s.day)).toISOString(), ...skipped }));
}

/** "Send this", with the words as staff left them. The job sends it within its hours. */
export async function approveMessage(admin: SupabaseClient, id: string, userId: string, edited: { subject?: unknown; body?: unknown }): Promise<void> {
  const m = await one<Message>(admin, "followup_messages", id, "message");
  const body = typeof edited.body === "string" ? edited.body.trim() : (m.body ?? "");
  const subject = typeof edited.subject === "string" ? edited.subject.replace(/\s+/g, " ").trim() : m.subject;
  if (!body) throw new FollowUpError("The message is empty.");
  if (body.length > (m.kind === "text" ? 1000 : 5000)) throw new FollowUpError("That message is too long.");
  if (m.kind === "email" && (!subject || subject.length > 150)) throw new FollowUpError("Give the email a subject of up to 150 characters.");
  const saved = check<{ id: string }[]>(await admin.from("followup_messages").update({ state: "approved", body, subject, approved_by: userId }).eq("id", id).eq("state", "waiting").select("id"));
  if (!saved?.length) throw new FollowUpError("That message isn't waiting anymore. Reload the page.");
}
