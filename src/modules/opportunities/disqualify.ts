// Server-only. Ends a lead or business that isn't a fit: by a click (Stage 58), or by
// their own answer on a lead form (Stage 61). And the way back.
import type { SupabaseClient } from "@supabase/supabase-js";
import { notQualifiedReason, NOT_QUALIFIED_ROLES, isQualified } from "@/modules/qualify/rules";
import { dropEmail, isStoppable, normalizeEmail } from "@/modules/automation/email";
import { isUnsorted, liftStops, needsReview, stopAddresses, type Lead, type StopReason } from "@/modules/automation/leads";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { isDisqualified, stageAfter } from "./moves";
import { transitionStage } from "./stageTransition";

export class DisqualifyError extends Error {}
export const disqualifiedReason = (reason: string) => `Disqualified: ${reason.replace(/\s+/g, " ").trim()}`;

export type DisqualifyTarget = { leadId?: string; opportunityId?: string; orgId?: string };

async function targetOf(admin: SupabaseClient, t: DisqualifyTarget): Promise<{ orgId: string; opportunityId: string | null }> {
  if (t.leadId) {
    const { data, error } = await admin.from("leads").select("org_id, opportunity_id").eq("id", t.leadId).maybeSingle();
    if (error) throw error;
    if (data) return { orgId: data.org_id as string, opportunityId: data.opportunity_id as string | null };
  } else if (t.opportunityId) {
    const { data, error } = await admin.from("opportunities").select("org_id").eq("id", t.opportunityId).maybeSingle();
    if (error) throw error;
    if (data) return { orgId: data.org_id as string, opportunityId: t.opportunityId };
  } else if (t.orgId) {
    const { data, error } = await admin.from("organizations").select("id").eq("id", t.orgId).maybeSingle();
    if (error) throw error;
    if (data) return { orgId: data.id as string, opportunityId: null };
  }
  throw new DisqualifyError("That record is no longer there. Reload the page.");
}

/** Every open deal of the company goes to Lost with the reason, its follow-up email stops, and the company becomes inactive. Never a client's. */
export async function disqualify(admin: SupabaseClient, target: DisqualifyTarget, reason: string, changedBy: string | null, stopReason: StopReason = "disqualified"): Promise<{ deals: number }> {
  const { orgId } = await targetOf(admin, target);
  const [org, deals, leads, contacts] = await Promise.all([
    admin.from("organizations").select("type").eq("id", orgId).single(),
    admin.from("opportunities").select("id, stage").eq("org_id", orgId),
    admin.from("leads").select("id, email").eq("org_id", orgId),
    admin.from("contacts").select("email").eq("org_id", orgId).not("email", "is", null),
  ]);
  for (const r of [org, deals, leads, contacts]) if (r.error) throw r.error;
  if (org.data!.type === "active_client" || (deals.data ?? []).some((d) => d.stage === "client")) throw new DisqualifyError("This business is a client, so it can't be disqualified.");

  // The addresses first: once they are on the stop list, nothing already due can slip out.
  const addresses = [...new Set([...(leads.data ?? []), ...(contacts.data ?? [])].map((r) => normalizeEmail(r.email as string)))];
  // A public form can carry anyone's address, so an answer on one never silences a deal that is live elsewhere. This deal gets no email either way: it is Lost.
  const stop = stopReason === "role" ? (await Promise.all(addresses.map(async (a) => ((await hasLiveDeal(admin, a, orgId)) ? [] : [a])))).flat() : addresses;
  await stopAddresses(admin, stop, stopReason);
  const { data: queued, error: queuedError } = await admin.from("automated_emails").select("id, kind").eq("org_id", orgId).eq("audience", "visitor").in("status", ["queued", "failed"]);
  if (queuedError) throw queuedError;
  for (const email of queued ?? []) if (isStoppable(email.kind as string)) await dropEmail(admin, email.id as string, "Disqualified");

  for (const deal of deals.data ?? []) {
    const { error } = await admin.from("opportunities").update({ lost_reason: disqualifiedReason(reason) }).eq("id", deal.id);
    if (error) throw error;
    await transitionStage(admin, deal.id as string, deal.stage as string, "lost", changedBy, { reason: reason.replace(/\s+/g, " ").trim(), automatic: stopReason === "role" });
  }
  const { error: orgError } = await admin.from("organizations").update({ status: "inactive" }).eq("id", orgId);
  if (orgError) throw orgError;
  // One that was waiting for review has its answer. Last, so a failure above leaves it waiting.
  const { error: reviewError } = await admin.from("leads").update({ reviewed_at: new Date().toISOString() }).eq("org_id", orgId).is("reviewed_at", null).not("review_reason", "is", null);
  if (reviewError) throw reviewError;
  await reconcileFunnel(admin);
  return { deals: deals.data?.length ?? 0 };
}

async function hasLiveDeal(admin: SupabaseClient, email: string, exceptOrgId: string): Promise<boolean> {
  const [leads, contacts] = await Promise.all([
    admin.from("leads").select("org_id").eq("email", email).neq("org_id", exceptOrgId),
    admin.from("contacts").select("org_id").ilike("email", email.replace(/[\\%_]/g, "\\$&")).neq("org_id", exceptOrgId),
  ]);
  for (const r of [leads, contacts]) if (r.error) throw r.error;
  const orgIds = [...new Set([...(leads.data ?? []), ...(contacts.data ?? [])].map((r) => r.org_id as string))];
  if (!orgIds.length) return false;
  const { data, error } = await admin.from("opportunities").select("id").in("org_id", orgIds).neq("stage", "lost").limit(1);
  if (error) throw error;
  return Boolean(data?.length);
}

/**
 * Acts on what a new lead answered about their role. Not qualified: the same
 * path as the Disqualify button. Qualified: an address stopped only because of
 * an earlier answer gets its follow-ups. Never asked, or waiting for staff
 * to review it: nothing happens.
 */
export async function sortLead(admin: SupabaseClient, lead: Pick<Lead, "id" | "email" | "business_role" | "review_reason" | "reviewed_at">): Promise<void> {
  if (needsReview(lead)) return;
  const qualified = isQualified(lead.business_role);
  if (qualified === null) return;
  if (qualified) await liftStops(admin, [lead.email], ["role"]);
  else await disqualify(admin, { leadId: lead.id }, notQualifiedReason(lead.business_role), null, "role");
  const { error } = await admin.from("leads").update({ sorted_at: new Date().toISOString() }).eq("id", lead.id);
  if (error) throw error;
}

/** The background job's safety net: finishes any not-qualified lead whose form request was cut short. */
export async function sortLeftovers(admin: SupabaseClient, now: number): Promise<void> {
  const { data, error } = await admin.from("leads").select("*").is("sorted_at", null).in("business_role", [...NOT_QUALIFIED_ROLES]).lte("created_at", new Date(now - 2 * 60_000).toISOString()).limit(100);
  if (error) throw error;
  for (const lead of (data ?? []) as Lead[]) await sortLead(admin, lead);
}

/** Disqualified, about to be, or waiting for review: no results email, no booking push, no owner alert. */
export async function isTurnedAway(admin: SupabaseClient, lead: Pick<Lead, "opportunity_id" | "business_role" | "sorted_at" | "review_reason" | "reviewed_at">): Promise<boolean> {
  if (isUnsorted(lead) || needsReview(lead)) return true;
  if (!lead.opportunity_id) return false;
  const { data, error } = await admin.from("opportunities").select("stage, lost_reason").eq("id", lead.opportunity_id).maybeSingle();
  if (error) throw error;
  return data ? isDisqualified(data as { stage: string; lost_reason: string | null }) : false;
}

/** Undoes a disqualification: the deal returns to the furthest stage it had really reached, the company is active again, and the follow-ups start over from today. */
export async function requalify(admin: SupabaseClient, opportunityId: string, changedBy: string | null): Promise<{ stage: string }> {
  const { data: deal, error } = await admin.from("opportunities").select("org_id, stage, lost_reason").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  if (!deal) throw new DisqualifyError("That business is no longer there. Reload the page.");
  if (!isDisqualified(deal as { stage: string; lost_reason: string | null })) throw new DisqualifyError("This business isn't disqualified. Reload the page.");
  const orgId = deal.org_id as string;
  const [history, finished, calls, leads, contacts] = await Promise.all([
    admin.from("opportunity_stage_history").select("from_stage").eq("opportunity_id", opportunityId).eq("to_stage", "lost").order("changed_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("assessments").select("id").eq("opportunity_id", opportunityId).eq("status", "completed").limit(1),
    admin.from("call_bookings").select("id, leads!inner(opportunity_id)").eq("leads.opportunity_id", opportunityId).eq("status", "booked").gte("starts_at", new Date().toISOString()).limit(1),
    admin.from("leads").select("id, email").eq("opportunity_id", opportunityId),
    admin.from("contacts").select("email").eq("org_id", orgId).not("email", "is", null),
  ]);
  for (const r of [history, finished, calls, leads, contacts]) if (r.error) throw r.error;

  // What happened while it was Lost (an assessment finished, a call booked) counts too.
  let stage = (history.data?.from_stage as string | null) ?? "lead";
  if (finished.data?.length) stage = stageAfter({ stage, lost_reason: null }, "assessment_finished") ?? stage;
  if (calls.data?.length) stage = stageAfter({ stage, lost_reason: null }, "call_booked") ?? stage;

  // The deal moves last: until it does, the button is still there to press again.
  const now = new Date().toISOString();
  const { error: leadError } = await admin.from("leads").update({ requalified_at: now, sorted_at: now }).eq("opportunity_id", opportunityId);
  if (leadError) throw leadError;
  await liftStops(admin, [...(leads.data ?? []), ...(contacts.data ?? [])].map((r) => r.email as string), ["disqualified", "role"]);
  const { error: orgError } = await admin.from("organizations").update({ status: "active" }).eq("id", orgId);
  if (orgError) throw orgError;
  await transitionStage(admin, opportunityId, "lost", stage, changedBy, { reason: "the disqualification was undone" });
  const { error: reasonError } = await admin.from("opportunities").update({ lost_reason: null }).eq("id", opportunityId);
  if (reasonError) throw reasonError;
  await reconcileFunnel(admin);
  return { stage };
}
