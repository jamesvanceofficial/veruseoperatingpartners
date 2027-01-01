import { mapPage, readPage, searchWords, type Paged } from "@/shared/paging";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { ownerToday, ownerZone } from "@/shared/ownerTime";
import { dateIn, zonedToUtc } from "@/modules/automation/time";
import { getAssessmentReport } from "@/modules/assessments/data";
import { DEFAULT_SUPPORT_TIER_FOR_BUILD, type BuildTier, type SupportTier } from "@/modules/assessments/buildTiers";
import { computeBuildRecommendation } from "@/modules/assessments/buildRecommendation";
import type { AssessmentReport } from "@/modules/assessments/types";
import { advanceDeal } from "@/modules/opportunities/stageTransition";
import { getBuildPackageByAssessmentId } from "@/modules/buildPackages/data";
import { basisFrom, followTiers, generateProposalContent, type ProposalBasis, type TieredValues } from "./generate";
import { PLAN_DEFAULTS, planOf, type Plan } from "./paymentPlan";
import { computePaymentSplit } from "./prices";
import type { Proposal, ProposalSource, ProposalListRow, ProposalDetail, ProposalStatus, PaymentTerms } from "./types";

/** Something staff can fix; the message is shown as it is. */
export class ProposalError extends Error {}

export async function createProposalFromAssessment(admin: SupabaseClient, assessmentId: string, preparedBy: string | null, dealId?: string): Promise<{ id: string }> {
  const { data: assessment, error: assessmentError } = await admin
    .from("assessments")
    .select("assessment_type, status, opportunity_id")
    .eq("id", assessmentId)
    .maybeSingle();
  if (assessmentError) throw assessmentError;
  if (!assessment) throw new ProposalError("Assessment not found.");
  if (assessment.assessment_type !== "full" || assessment.status !== "completed") {
    throw new ProposalError("A proposal can only be generated from a completed Full Assessment.");
  }

  const report = await getAssessmentReport(admin, assessmentId);
  if (!report) throw new ProposalError("Could not load this assessment's report.");
  return insertProposal(admin, { report, source: "full_assessment", opportunityId: (assessment.opportunity_id as string | null) ?? dealId ?? null, preparedBy });
}

/**
 * Stage 58 — straight from the results call. Uses the deal's finished free
 * assessment, or its completed full Business Assessment when there is one.
 */
export async function createProposalFromDeal(admin: SupabaseClient, opportunityId: string, preparedBy: string | null): Promise<{ id: string }> {
  const { data: deal, error } = await admin.from("opportunities").select("id, org_id, stage").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  if (deal?.stage === "lost") throw new ProposalError("This business is Lost or disqualified. Bring it back on its page first.");
  if (!deal) throw new ProposalError("That business is no longer in the pipeline.");
  const assessment = await finishedAssessment(admin, deal as { id: string; org_id: string });
  if (!assessment) throw new ProposalError("This business has no finished assessment yet. The proposal is written from their free assessment.");
  if (assessment.type === "full") return createProposalFromAssessment(admin, assessment.id, preparedBy, opportunityId);

  const [report, org, call] = await Promise.all([
    getAssessmentReport(admin, assessment.id),
    admin.from("organizations").select("annual_revenue_estimate, employee_count_estimate, location_count").eq("id", deal.org_id).maybeSingle(),
    admin.from("meetings").select("notes").eq("opportunity_id", opportunityId).eq("meeting_type", "discovery_call").is("cancelled_at", null).not("notes", "is", null).order("scheduled_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!report) throw new ProposalError("Could not load this business's free assessment.");
  if (org.error) throw org.error;
  if (call.error) throw call.error;
  return insertProposal(admin, {
    report,
    source: "free_assessment",
    opportunityId,
    preparedBy,
    tiers: tiersForFreeAssessment(report, org.data),
    callNotes: (call.data?.notes as string | null)?.trim() || null,
  });
}

/** The recommendation logic where the company's size is known; otherwise Foundation Build with its paired support tier. */
export function tiersForFreeAssessment(
  report: Pick<AssessmentReport, "orgName" | "categoryScores"> & { assessment: Pick<AssessmentReport["assessment"], "enterprise_score"> },
  org: { annual_revenue_estimate: number | null; employee_count_estimate: number | null; location_count: number | null } | null
): { buildTier: BuildTier; supportTier: SupportTier } {
  if (!org || (org.annual_revenue_estimate === null && org.employee_count_estimate === null)) return { buildTier: "foundation", supportTier: DEFAULT_SUPPORT_TIER_FOR_BUILD.foundation };
  const { buildTier, supportTier } = computeBuildRecommendation({
    orgName: report.orgName,
    enterpriseScore: report.assessment.enterprise_score ?? 0,
    categoryScores: report.categoryScores,
    annualRevenueEstimate: org.annual_revenue_estimate,
    employeeCountEstimate: org.employee_count_estimate,
    locationCount: org.location_count,
    realRevenue: null,
    netProfitMarginPct: null,
    realHeadcount: null,
    hasWebsite: null,
    hasGoogleBusinessProfile: false,
    hasPortalNeed: false,
    automationTaskCount: 0,
  });
  return { buildTier, supportTier };
}

/** The assessment a deal's proposal is written from: this deal's own first, then its company's; a completed full one before a free one. */
async function finishedAssessment(supabase: SupabaseClient, deal: { id: string; org_id: string }): Promise<{ id: string; type: "quick_scan" | "full" } | null> {
  const { data, error } = await supabase.from("assessments").select("id, assessment_type, opportunity_id").eq("org_id", deal.org_id).eq("status", "completed").order("completed_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []).filter((a) => a.opportunity_id === deal.id || a.opportunity_id === null || !(data ?? []).some((o) => o.opportunity_id === deal.id));
  const pick = rows.find((a) => a.assessment_type === "full") ?? rows[0];
  return pick ? { id: pick.id as string, type: pick.assessment_type as "quick_scan" | "full" } : null;
}

export type DealProposalState = { /** The business is Lost or disqualified: nothing new is offered. */ lost: boolean; ready: boolean; latest: { id: string; status: ProposalStatus } | null };

/** What the "Create proposal" control on a deal, lead or meeting shows. */
export async function getDealProposalState(supabase: SupabaseClient, opportunityId: string): Promise<DealProposalState | null> {
  const { data: deal, error } = await supabase.from("opportunities").select("id, org_id, stage").eq("id", opportunityId).maybeSingle();
  if (error) throw error;
  if (!deal) return null;
  const [assessment, latest] = await Promise.all([
    finishedAssessment(supabase, deal as { id: string; org_id: string }),
    supabase.from("proposals").select("id, status").eq("opportunity_id", opportunityId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (latest.error) throw latest.error;
  return { lost: deal.stage === "lost", ready: Boolean(assessment), latest: (latest.data as { id: string; status: ProposalStatus } | null) ?? null };
}

/** Who the proposal's email goes to: the person who filled in the form, else the deal's contact, else the company's. */
async function recipientFor(admin: SupabaseClient, orgId: string, opportunityId: string | null): Promise<{ client_name: string | null; client_email: string | null }> {
  if (opportunityId) {
    const { data: lead, error } = await admin.from("leads").select("full_name, email").eq("opportunity_id", opportunityId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    if (lead) return { client_name: lead.full_name as string, client_email: lead.email as string };
  }
  const [deal, contacts] = await Promise.all([
    opportunityId ? admin.from("opportunities").select("primary_contact_id").eq("id", opportunityId).maybeSingle() : Promise.resolve({ data: null, error: null }),
    admin.from("contacts").select("id, full_name, email, is_primary").eq("org_id", orgId).not("email", "is", null).order("is_primary", { ascending: false }).order("created_at", { ascending: true }),
  ]);
  if (deal.error) throw deal.error;
  if (contacts.error) throw contacts.error;
  const rows = contacts.data ?? [];
  const contact = rows.find((c) => c.id === deal.data?.primary_contact_id) ?? rows[0];
  return { client_name: (contact?.full_name as string) ?? null, client_email: (contact?.email as string) ?? null };
}

/** The payment plan a new proposal starts with, from Settings. */
async function defaultPlan(admin: SupabaseClient): Promise<Plan> {
  const { data, error } = await admin.from("automation_settings").select("default_payment_terms, default_deposit_percent, default_payment_count").eq("id", 1).maybeSingle();
  if (error) throw error;
  return data ? { terms: data.default_payment_terms as PaymentTerms, percent: data.default_deposit_percent as number, count: data.default_payment_count as number } : PLAN_DEFAULTS;
}

async function insertProposal(
  admin: SupabaseClient,
  p: { report: AssessmentReport; source: ProposalSource; opportunityId: string | null; preparedBy: string | null; tiers?: { buildTier: BuildTier; supportTier: SupportTier }; callNotes?: string | null }
): Promise<{ id: string }> {
  const content = generateProposalContent(p.report, p.source, p.tiers);
  const plan = await defaultPlan(admin);
  const { deposit, balance } = computePaymentSplit(content.buildPrice, plan.terms, plan);
  const recipient = await recipientFor(admin, p.report.assessment.org_id, p.opportunityId);

  const { data, error } = await admin
    .from("proposals")
    .insert({
      org_id: p.report.assessment.org_id,
      assessment_id: p.report.assessment.id,
      opportunity_id: p.opportunityId,
      prepared_by: p.preparedBy,
      proposal_date: ownerToday(),
      source: p.source,
      call_notes_text: p.callNotes ?? null,
      ...recipient,
      company_name: content.companyName,
      enterprise_score: content.enterpriseScore,
      band_label: content.bandLabel,
      constraints_text: content.constraintsText,
      build_tier: content.buildTier,
      recommendation_text: content.recommendationText,
      scope_of_work_text: content.scopeOfWorkText,
      included_text: content.includedText,
      excluded_text: content.excludedText,
      timeline_text: content.timelineText,
      build_price: content.buildPrice,
      payment_terms: plan.terms,
      deposit_percent: plan.percent,
      payment_count: plan.count,
      deposit_amount: deposit,
      balance_amount: balance,
      support_tier: content.supportTier,
      support_price_label: content.supportPriceLabel,
      first_year_value: content.firstYearValue,
      investment_notes: content.investmentNotes,
      verus_responsibilities_text: content.verusResponsibilitiesText,
      client_responsibilities_text: content.clientResponsibilitiesText,
      next_steps_text: content.nextStepsText,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id as string };
}

/** What the tier-dependent text was written from, read back from the source assessment. Null when that is gone. */
export async function basisOf(admin: SupabaseClient, proposal: Pick<Proposal, "assessment_id" | "source">): Promise<ProposalBasis | null> {
  const report = proposal.assessment_id ? await getAssessmentReport(admin, proposal.assessment_id) : null;
  return report ? basisFrom(report, proposal.source) : null;
}

export async function getProposalByAssessmentId(supabase: SupabaseClient, assessmentId: string): Promise<{ id: string } | null> {
  const { data, error } = await supabase.from("proposals").select("id").eq("assessment_id", assessmentId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data as { id: string } | null;
}

async function attachOrgNames(supabase: SupabaseClient, orgIds: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(orgIds)];
  if (unique.length === 0) return new Map();
  const { data, error } = await supabase.from("organizations").select("id, name").in("id", unique);
  if (error) throw error;
  return new Map((data ?? []).map((o) => [o.id as string, o.name as string]));
}

export async function listProposals(supabase: SupabaseClient, filters: { orgId?: string; status?: string; q?: string; page?: number } = {}): Promise<Paged<ProposalListRow>> {
  const words = searchWords(filters.q);
  const found = await readPage<Record<string, unknown> & { build_tier: ProposalListRow["buildTier"] }>(() => {
  let query = supabase.from("proposals").select("id, org_id, status, build_tier, build_price, proposal_date, sent_at", { count: "exact" }).order("created_at", { ascending: false }).order("id");
  if (words) query = query.ilike("list_search", `%${words}%`);
  if (filters.orgId) query = query.eq("org_id", filters.orgId);
  if (filters.status) query = query.eq("status", filters.status);
  return query;
  }, filters.page);
  const rows = found.rows;

  const orgNameMap = await attachOrgNames(supabase, rows.map((r) => r.org_id as string));
  return mapPage(found, rows.map((r) => ({
    id: r.id as string,
    orgId: r.org_id as string,
    orgName: orgNameMap.get(r.org_id as string) ?? "Unknown organization",
    status: r.status as ProposalStatus,
    buildTier: r.build_tier,
    buildPrice: r.build_price as number | null,
    proposalDate: r.proposal_date as string,
    sentAt: r.sent_at as string | null,
  })));
}

export async function getProposalDetail(supabase: SupabaseClient, id: string): Promise<ProposalDetail | null> {
  const { data, error } = await supabase.from("proposals").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const proposal = data as Proposal;

  const [orgResult, preparedByResult] = await Promise.all([
    supabase.from("organizations").select("name").eq("id", proposal.org_id).maybeSingle(),
    proposal.prepared_by ? supabase.from("profiles").select("full_name, email").eq("id", proposal.prepared_by).maybeSingle() : Promise.resolve({ data: null, error: null }),
  ]);
  if (orgResult.error) throw orgResult.error;

  const preparedBy = preparedByResult.data as { full_name: string | null; email: string | null } | null;

  return {
    proposal,
    orgName: (orgResult.data?.name as string | undefined) ?? "Unknown organization",
    preparedByName: preparedBy ? (preparedBy.full_name ?? preparedBy.email) : null,
  };
}

export async function getProposalByToken(admin: SupabaseClient, token: string): Promise<Proposal | null> {
  const { data, error } = await admin.from("proposals").select("*").eq("share_token", token).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const proposal = data as Proposal;
  return linkWorks(proposal) ? proposal : null;
}

export type ProposalUpdateInput = Partial<{
  companyName: string;
  proposalDate: string;
  enterpriseScore: number | null;
  bandLabel: string | null;
  constraintsText: string | null;
  buildTier: string | null;
  recommendationText: string | null;
  scopeOfWorkText: string | null;
  includedText: string | null;
  excludedText: string | null;
  timelineText: string | null;
  buildPrice: number | null;
  paymentTerms: PaymentTerms;
  supportTier: string | null;
  supportPriceLabel: string | null;
  firstYearValue: number | null;
  investmentNotes: string | null;
  verusResponsibilitiesText: string | null;
  clientResponsibilitiesText: string | null;
  nextStepsText: string | null;
  callNotesText: string | null;
  clientName: string | null;
  clientEmail: string | null;
  paymentLink: string | null;
  monthlyPaymentLink: string | null;
  depositPercent: number;
  paymentCount: number;
  validUntil: string | null;
  platforms: string[];
}>;

const FIELD_MAP: Record<string, string> = {
  companyName: "company_name",
  proposalDate: "proposal_date",
  enterpriseScore: "enterprise_score",
  bandLabel: "band_label",
  constraintsText: "constraints_text",
  buildTier: "build_tier",
  recommendationText: "recommendation_text",
  scopeOfWorkText: "scope_of_work_text",
  includedText: "included_text",
  excludedText: "excluded_text",
  timelineText: "timeline_text",
  buildPrice: "build_price",
  supportTier: "support_tier",
  supportPriceLabel: "support_price_label",
  firstYearValue: "first_year_value",
  investmentNotes: "investment_notes",
  verusResponsibilitiesText: "verus_responsibilities_text",
  clientResponsibilitiesText: "client_responsibilities_text",
  nextStepsText: "next_steps_text",
  callNotesText: "call_notes_text",
  clientName: "client_name",
  clientEmail: "client_email",
  paymentLink: "payment_link",
  monthlyPaymentLink: "monthly_payment_link",
  validUntil: "valid_until",
  platforms: "platforms",
};

export async function updateProposal(admin: SupabaseClient, id: string, input: ProposalUpdateInput): Promise<void> {
  const { data, error: readError } = await admin.from("proposals").select("*").eq("id", id).maybeSingle();
  if (readError) throw readError;
  if (!data) throw new ProposalError("Proposal not found.");
  const current = data as Proposal;

  // Stage 58 — a new build size, support tier or price carries through to everything that depends on it.
  const stored: TieredValues = {
    buildTier: current.build_tier,
    supportTier: current.support_tier,
    buildPrice: current.build_price === null ? null : Number(current.build_price),
    supportPriceLabel: current.support_price_label,
    firstYearValue: current.first_year_value === null ? null : Number(current.first_year_value),
    investmentNotes: current.investment_notes ?? "",
    recommendationText: current.recommendation_text ?? "",
    scopeOfWorkText: current.scope_of_work_text ?? "",
    includedText: current.included_text ?? "",
    excludedText: current.excluded_text ?? "",
    timelineText: current.timeline_text ?? "",
  };
  const submitted = Object.fromEntries(Object.entries(stored).map(([key, value]) => {
    const given = (input as Record<string, unknown>)[key];
    return [key, given === undefined ? value : typeof value === "string" && given === null ? "" : given];
  })) as TieredValues;
  const changed = submitted.buildTier !== stored.buildTier || submitted.supportTier !== stored.supportTier || submitted.buildPrice !== stored.buildPrice;
  const values: Record<string, unknown> = { ...input, ...(changed ? followTiers(await basisOf(admin, current), stored, submitted) : {}) };

  const patch: Record<string, unknown> = {};
  for (const [key, column] of Object.entries(FIELD_MAP)) if (values[key] !== undefined) patch[column] = values[key] === "" ? null : values[key];

  const price = patch.build_price !== undefined ? (patch.build_price as number | null) : stored.buildPrice;
  if (current.status === "accepted" && price !== stored.buildPrice) throw new ProposalError("They signed this price, and their payments are set from it. To change it, set the proposal back to Draft first.");
  const before = planOf(current);
  const plan: Plan = { terms: input.paymentTerms ?? before.terms, percent: input.depositPercent ?? before.percent, count: input.paymentCount ?? before.count };
  const planChanged = plan.terms !== before.terms || (plan.terms === "deposit_payments" && (plan.percent !== before.percent || plan.count !== before.count));
  if (planChanged && current.status !== "draft") throw new ProposalError("The payment plan can only change before the proposal is sent. Set it back to Draft first.");
  if (planChanged) Object.assign(patch, { payment_terms: plan.terms, deposit_percent: plan.percent, payment_count: plan.count });
  if (planChanged || price !== stored.buildPrice) {
    const { deposit, balance } = computePaymentSplit(price, plan.terms, plan);
    patch.deposit_amount = deposit;
    patch.balance_amount = balance;
  }
  // A later "Valid until" is no use if the private link stops working before it.
  if (current.status === "sent" && input.validUntil) Object.assign(patch, keepLinkUntil(current, input.validUntil));

  if (Object.keys(patch).length === 0) return;
  const { error } = await admin.from("proposals").update(patch).eq("id", id);
  if (error) throw error;
}

const linkWorks = (p: Pick<Proposal, "share_token" | "share_token_revoked_at" | "share_token_expires_at">) =>
  Boolean(p.share_token) && !p.share_token_revoked_at && (!p.share_token_expires_at || Date.parse(p.share_token_expires_at) > Date.now());

/** Marked by hand, with no email (Stage 59's "Send to client" is in send.ts). Starts the reminder clock, makes sure there is a private link to open, and moves the deal to Proposal sent. */
export async function markProposalSent(admin: SupabaseClient, id: string, changedBy: string | null): Promise<void> {
  const { data, error: readError } = await admin.from("proposals").select("*").eq("id", id).maybeSingle();
  if (readError) throw readError;
  if (!data) throw new ProposalError("Proposal not found.");
  const proposal = data as Proposal;
  if (proposal.status === "sent") return;
  if (proposal.build_price === null) throw new ProposalError("Set a build price before sending this proposal.");
  await clearSchedule(admin, proposal);
  await ensureProposalLink(admin, proposal);
  if (await startWaiting(admin, proposal)) await advanceDeal(admin, proposal.opportunity_id, "proposal_sent", changedBy);
}

const VALID_DAYS = 30;
const plusDays = (day: string, n: number) => new Date(Date.parse(day) + n * 86_400_000).toISOString().slice(0, 10);

/** The last day the proposal stands: the date set by hand, else 30 days after it was sent. Null while it hasn't been sent. */
export function validUntil(p: Pick<Proposal, "valid_until" | "sent_at">): string | null {
  return p.valid_until ?? (p.sent_at ? plusDays(dateIn(new Date(p.sent_at), ownerZone()), VALID_DAYS) : null);
}

/** Midnight at the end of that day, where the owner is. */
function endOf(day: string): string {
  const [y, m, d] = plusDays(day, 1).split("-").map(Number);
  return (zonedToUtc(y, m, d, 0, 0, ownerZone()) ?? zonedToUtc(y, m, d, 1, 0, ownerZone())!).toISOString();
}

/** What to save so a working link lasts through that day. Never shortens it. */
const keepLinkUntil = (p: Proposal, day: string) => (linkWorks(p) && p.share_token_expires_at && Date.parse(p.share_token_expires_at) < Date.parse(endOf(day)) ? { share_token_expires_at: endOf(day) } : {});

/** The private link's token, for a proposal going out now: the one that works, or a new one. It lasts at least as long as the proposal is valid. */
export async function ensureProposalLink(admin: SupabaseClient, proposal: Proposal): Promise<string> {
  const today = ownerToday();
  const day = proposal.valid_until && proposal.valid_until >= today ? proposal.valid_until : plusDays(today, VALID_DAYS);
  const token = linkWorks(proposal) ? proposal.share_token! : await generateProposalShareLink(admin, proposal.id, null);
  const patch = linkWorks(proposal) ? keepLinkUntil(proposal, day) : { share_token_expires_at: endOf(day) };
  if (Object.keys(patch).length) {
    const { error } = await admin.from("proposals").update(patch).eq("id", proposal.id);
    if (error) throw error;
  }
  return token;
}

/** Taking back an acceptance takes its payment schedule with it, but never a payment already received. */
async function clearSchedule(admin: SupabaseClient, before: Pick<Proposal, "id" | "status">): Promise<void> {
  if (before.status !== "accepted") return;
  const { data, error } = await admin.from("client_payments").select("id, paid_on").eq("proposal_id", before.id);
  if (error) throw error;
  if ((data ?? []).some((p) => p.paid_on)) throw new ProposalError("A payment on this proposal is marked paid, so its answer can't be undone. Mark the payment unpaid first, or make a new proposal.");
  const { error: deleteError } = await admin.from("client_payments").delete().eq("proposal_id", before.id).is("paid_on", null);
  if (deleteError) throw deleteError;
}
async function clearScheduleOf(admin: SupabaseClient, id: string): Promise<void> {
  const { data, error } = await admin.from("proposals").select("id, status").eq("id", id).maybeSingle();
  if (error) throw error;
  if (data) await clearSchedule(admin, data as Pick<Proposal, "id" | "status">);
}

/**
 * Marks it sent as of now, clearing any earlier answer. Null when someone
 * else got there first: it only applies to the proposal exactly as it was read.
 */
export async function startWaiting(admin: SupabaseClient, before: Proposal, recipient: { client_name: string | null; client_email: string } | null = null): Promise<Proposal | null> {
  if (before.build_price === null) throw new ProposalError("Set a build price before sending this proposal.");
  const query = admin
    .from("proposals")
    .update({ status: "sent", sent_at: new Date().toISOString(), accepted_at: null, declined_at: null, decline_reason: null, signed_name: null, signed_title: null, answered_done_at: null, ...(before.valid_until && before.valid_until < ownerToday() ? { valid_until: null } : {}), ...recipient })
    .eq("id", before.id)
    .eq("status", before.status);
  const { data, error } = await (before.sent_at ? query.eq("sent_at", before.sent_at) : query.is("sent_at", null)).select("*");
  if (error) throw error;
  return (data?.[0] as Proposal | undefined) ?? null;
}

/** Back to a draft, by hand. Of what followed an answer, only the unpaid payment schedule is undone. */
export async function returnProposalToDraft(admin: SupabaseClient, id: string): Promise<void> {
  await clearScheduleOf(admin, id);
  const { error } = await admin.from("proposals").update({ status: "draft", answered_done_at: null }).eq("id", id);
  if (error) throw error;
}

/**
 * Records the answer. From the private link only a sent proposal can be
 * answered, and only once: matching on the status means a double click or
 * two open tabs can't both win. Returns false when it was already answered.
 * What follows is done by finishAnswer() in afterAnswer.ts.
 */
export async function recordProposalAcceptance(admin: SupabaseClient, id: string, input: { signedName: string; signedTitle: string } | null): Promise<boolean> {
  let query = admin
    .from("proposals")
    // The signed document's link goes in the confirmation email, so it stops expiring.
    .update({ status: "accepted", accepted_at: new Date().toISOString(), declined_at: null, decline_reason: null, answered_done_at: null, share_token_expires_at: null, signed_name: input?.signedName ?? null, signed_title: input?.signedTitle || null })
    .eq("id", id);
  query = input ? query.eq("status", "sent") : query.neq("status", "accepted");
  const { data, error } = await query.select("id");
  if (error) throw error;
  return Boolean(data?.length);
}

export async function recordProposalDecline(admin: SupabaseClient, id: string, reason: string | null, byStaff = false): Promise<boolean> {
  if (byStaff) await clearScheduleOf(admin, id);
  let query = admin.from("proposals").update({ status: "declined", declined_at: new Date().toISOString(), decline_reason: reason, answered_done_at: null }).eq("id", id);
  query = byStaff ? query.neq("status", "declined") : query.eq("status", "sent");
  const { data, error } = await query.select("id");
  if (error) throw error;
  return Boolean(data?.length);
}

/** The build package an accepted proposal led to. */
export async function getProposalPackage(supabase: SupabaseClient, proposal: Pick<Proposal, "id" | "assessment_id">): Promise<{ id: string } | null> {
  const { data, error } = await supabase.from("build_packages").select("id").eq("proposal_id", proposal.id).maybeSingle();
  if (error) throw error;
  return (data as { id: string } | null) ?? (proposal.assessment_id ? getBuildPackageByAssessmentId(supabase, proposal.assessment_id) : null);
}

export async function generateProposalShareLink(admin: SupabaseClient, proposalId: string, expiresInDays: number | null): Promise<string> {
  const token = randomBytes(24).toString("base64url");
  const expiresAt = expiresInDays ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000).toISOString() : null;
  const { error } = await admin.from("proposals").update({ share_token: token, share_token_expires_at: expiresAt, share_token_revoked_at: null }).eq("id", proposalId);
  if (error) throw error;
  return token;
}

export async function revokeProposalShareLink(admin: SupabaseClient, proposalId: string): Promise<void> {
  const { error } = await admin.from("proposals").update({ share_token_revoked_at: new Date().toISOString() }).eq("id", proposalId);
  if (error) throw error;
}

export async function getProposalDeletePreview(supabase: SupabaseClient, id: string): Promise<{ companyName: string; status: ProposalStatus; payments: number; paid: number }> {
  const [{ data, error }, payments] = await Promise.all([supabase.from("proposals").select("company_name, status").eq("id", id).maybeSingle(), supabase.from("client_payments").select("paid_on").eq("proposal_id", id)]);
  if (error) throw error;
  if (payments.error) throw payments.error;
  const rows = payments.data ?? [];
  return { companyName: (data?.company_name as string | undefined) ?? "this proposal", status: (data?.status as ProposalStatus | undefined) ?? "draft", payments: rows.length, paid: rows.filter((p) => p.paid_on).length };
}

export async function deleteProposal(admin: SupabaseClient, id: string): Promise<void> {
  const { error } = await admin.from("proposals").delete().eq("id", id);
  if (error) throw error;
}

/** They opened it (Stage 70). One row an hour is enough to see that they came back. */
export async function recordView(admin: SupabaseClient, proposalId: string): Promise<void> {
  const hour = new Date(Date.now() - 60 * 60_000).toISOString();
  const { data, error } = await admin.from("proposal_views").select("id").eq("proposal_id", proposalId).gte("viewed_at", hour).limit(1);
  const saved = error || data.length ? { error } : await admin.from("proposal_views").insert({ proposal_id: proposalId });
  if (saved.error) console.error("[proposals] view not recorded:", saved.error.message);
}
