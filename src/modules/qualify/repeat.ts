// Server-only. Stage 62: recognizing someone who writes again, and keeping their new form with the lead they already are.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newToken, normalizeEmail } from "@/modules/automation/email";
import { isToken, isUnsorted, isUuid, needsReview, type Lead } from "@/modules/automation/leads";
import { isDisqualified } from "@/modules/opportunities/moves";
import { formatLongDate } from "@/shared/format";
import { isTimeZone } from "@/modules/automation/time";
import { consentColumns, type Consent } from "./consent";
import { listAdNames } from "@/modules/marketingOps/nameStore";
import { adLine, type LeadTags } from "./leadFacts";
import { industryFrom, isQualified, phoneKey, repeatRule, ROLE_LABELS, type Answers, type BusinessRole, type LeadState } from "./rules";

type Deal = { id: string; stage: string; lost_reason: string | null };
type Match = { lead: Lead; state: LeadState; deal: Deal | null };

async function withStates(admin: SupabaseClient, leads: Lead[]): Promise<Match[]> {
  const ids = leads.map((l) => l.opportunity_id).filter((id): id is string => Boolean(id));
  const { data, error } = ids.length ? await admin.from("opportunities").select("id, stage, lost_reason").in("id", ids) : { data: [], error: null };
  if (error) throw error;
  const deals = new Map((data as Deal[]).map((d) => [d.id, d]));
  return leads.map((lead) => {
    const deal = deals.get(lead.opportunity_id ?? "") ?? null;
    return { lead, deal, state: isUnsorted(lead) || (deal && isDisqualified(deal)) ? "disqualified" : needsReview(lead) ? "review" : "live" };
  });
}

export type Repeat =
  | { decision: "new"; reviewReason: null }
  | { decision: "review"; reviewReason: string }
  /** `stage`: where the deal they already have stands. */
  | { decision: "attach"; reviewReason: null; lead: Lead; state: LeadState; stage: string | null };

/** Compares a form with the leads already here: by email, or by phone when that email is new to us. */
export async function findRepeat(admin: SupabaseClient, form: { email: string; phone: string; role: BusinessRole | null }): Promise<Repeat> {
  const find = async (column: "email" | "phone_key", value: string): Promise<Match[]> => {
    const { data, error } = await admin.from("leads").select("*").eq(column, value).order("created_at", { ascending: false });
    if (error) throw error;
    return withStates(admin, (data ?? []) as Lead[]);
  };
  const phone = phoneKey(form.phone);
  let by = "email";
  let matches = form.email ? await find("email", normalizeEmail(form.email)) : [];
  if (!matches.length && phone) {
    by = "phone number";
    matches = await find("phone_key", phone);
  }
  const decision = repeatRule(matches.map((m) => m.state), form.role);
  if (decision === "new") return { decision, reviewReason: null };
  if (decision === "attach") {
    const { lead, state, deal } = matches.find((m) => m.state === "live") ?? matches.find((m) => m.state === "review")!;
    return { decision, reviewReason: null, lead, state, stage: deal?.stage ?? null };
  }
  const { lead, deal } = matches[0];
  const why = deal?.lost_reason?.replace(/^disqualified:?\s*/i, "").trim() || "no reason given";
  return {
    decision,
    reviewReason: `This ${by} was used before by ${lead.full_name}, ${lead.company_name}, a lead from ${formatLongDate(lead.created_at)} that was disqualified (${why}). The new form says ${ROLE_LABELS[form.role!]}.`,
  };
}

export type Submission = {
  id: string;
  lead_id: string;
  token: string;
  full_name: string;
  company_name: string;
  email: string;
  phone: string | null;
  business_role: Answers["role"];
  team_size: Answers["teamSize"];
  business_type: Answers["businessType"];
  business_type_other: string | null;
  website: string | null;
};

export const answersOf = (r: Pick<Submission, "business_role" | "team_size" | "business_type" | "business_type_other" | "website">): Answers => ({ role: r.business_role, teamSize: r.team_size, businessType: r.business_type, businessTypeOther: r.business_type_other, website: r.website });

export type Form = { origin: "contact_form" | "quick_scan" | "webhook" | "api" | "chat"; fullName: string; companyName: string; email: string; phone: string; answers: Answers; /** What hurts, in their words. */ hurts?: string; message: string; visitId: unknown; consent?: Consent | null; timeZone?: unknown };

/** Keeps a repeat form with its lead, and fills in what we didn't know yet. Nothing already on file is replaced: anyone can type anyone's address into a form. */
export async function attachForm(admin: SupabaseClient, lead: Lead, form: Form): Promise<Submission> {
  const a = form.answers;
  const { data, error } = await admin
    .from("lead_submissions")
    .insert({
      lead_id: lead.id,
      token: newToken(),
      origin: form.origin,
      full_name: form.fullName,
      company_name: form.companyName,
      email: normalizeEmail(form.email),
      phone: form.phone || null,
      business_role: a.role,
      team_size: a.teamSize,
      business_type: a.businessType,
      business_type_other: a.businessTypeOther,
      website: a.website,
      message: form.message || null,
      visit_id: isUuid(form.visitId) ? form.visitId : null,
      ...consentColumns(form.consent),
    })
    .select("*")
    .single();
  if (error) throw error;
  try {
    // An answer that doesn't qualify is only kept on the form above: on the lead it would disqualify someone who is already in play.
    if (isQualified(a.role)) await fillBlanks(admin, lead, form);
  } catch (err) {
    console.error("[automation] lead details not filled in:", err instanceof Error ? err.message : JSON.stringify(err));
  }
  try {
    await recordConsent(admin, lead, form);
  } catch (err) {
    console.error("[automation] agreement not added to the lead:", err instanceof Error ? err.message : JSON.stringify(err));
  }
  return data as Submission;
}

/**
 * The agreement on a repeat form counts for the lead itself only when it is
 * theirs: the same email, and no other phone number than the one on file.
 * Otherwise it stays on that form, or someone could sign up a stranger's phone.
 */
async function recordConsent(admin: SupabaseClient, lead: Lead, form: Form): Promise<void> {
  const typed = phoneKey(form.phone);
  if (!form.consent || normalizeEmail(form.email) !== lead.email || (typed && lead.phone_key && typed !== lead.phone_key)) return;
  const { error } = await admin.from("leads").update({ ...consentColumns(form.consent), ...(!lead.time_zone && isTimeZone(form.timeZone) ? { time_zone: form.timeZone } : {}) }).eq("id", lead.id);
  if (error) throw error;
  if (!lead.contact_id) return;
  const { error: contactError } = await admin.from("contacts").update(consentColumns(form.consent)).eq("id", lead.contact_id);
  if (contactError) throw contactError;
}

async function fillBlanks(admin: SupabaseClient, lead: Lead, form: Form): Promise<void> {
  const a = form.answers;
  const save = async (table: string, id: string | null, now: Record<string, unknown> | null, add: Record<string, unknown>) => {
    const blanks = Object.fromEntries(Object.entries(add).filter(([k, v]) => v && now && !now[k]));
    if (!id || !Object.keys(blanks).length) return;
    const { error } = await admin.from(table).update(blanks).eq("id", id);
    if (error) throw error;
  };
  await save("leads", lead.id, lead, { business_role: a.role, team_size: a.teamSize, website: a.website, phone_key: phoneKey(form.phone), ...(lead.business_type ? {} : { business_type: a.businessType, business_type_other: a.businessTypeOther }) });
  const { data: org, error } = await admin.from("organizations").select("type, industry, website, business_role, team_size").eq("id", lead.org_id).maybeSingle();
  if (error) throw error;
  if (lead.opportunity_id && form.hurts) {
    const { data: record, error: recordError } = await admin.from("opportunities").select("pain_points").eq("id", lead.opportunity_id).maybeSingle();
    if (recordError) throw recordError;
    await save("opportunities", lead.opportunity_id, record, { pain_points: form.hurts });
  }
  // A client's record is never touched by a public form.
  if (org && org.type !== "active_client") await save("organizations", lead.org_id, org, { industry: industryFrom(a), website: a.website, business_role: a.role, team_size: a.teamSize });
  if (lead.contact_id && normalizeEmail(form.email) === lead.email) {
    const { data: contact, error: contactError } = await admin.from("contacts").select("phone, business_role, team_size").eq("id", lead.contact_id).maybeSingle();
    if (contactError) throw contactError;
    await save("contacts", lead.contact_id, contact, { phone: form.phone, business_role: a.role, team_size: a.teamSize });
  }
}

export async function getSubmission(admin: SupabaseClient, token: string): Promise<{ submission: Submission; lead: Lead } | null> {
  if (!isToken(token)) return null;
  const { data: submission, error } = await admin.from("lead_submissions").select("*").eq("token", token).maybeSingle();
  if (error) throw error;
  if (!submission) return null;
  const { data: lead, error: leadError } = await admin.from("leads").select("*").eq("id", submission.lead_id).maybeSingle();
  if (leadError) throw leadError;
  return lead ? { submission: submission as Submission, lead: lead as Lead } : null;
}

/** The ad line for an alert, by name. Never fails the form over it. */
export const adLineFor = async (admin: SupabaseClient, lead: LeadTags | null): Promise<string> => adLine(lead, lead ? await listAdNames(admin).catch(() => []) : []);
