// Server-only. The lead record that sits beside the CRM records a website
// form creates: where they came from, and the private links their emails use.
import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { FOLLOW_UP_STAGES } from "@/modules/opportunities/moves";
import { consentColumns, type Consent } from "@/modules/qualify/consent";
import { isQualified, NO_ANSWERS, phoneKey, type Answers, type BusinessRole, type BusinessType, type TeamSize } from "@/modules/qualify/rules";
import { publicPath } from "@/modules/tracking/paths";
import { isTimeZone } from "./time";
import { hasStopped, newToken, normalizeEmail, queueEmail } from "./email";
import { instantReply, scanResult, type EmailContent } from "./templates";

export type Lead = {
  id: string;
  org_id: string;
  contact_id: string | null;
  opportunity_id: string | null;
  /** webhook and api (Stage 64): sent by another system, or added with an API key. call (Stage 70): they phoned, so there is no email address. */
  origin: "contact_form" | "quick_scan" | "booking" | "webhook" | "api" | "chat" | "call";
  full_name: string;
  email: string;
  company_name: string;
  booking_token: string;
  stop_token: string;
  visit_id: string | null;
  first_source: string | null;
  first_referrer: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  fbclid: string | null;
  landing_page: string | null;
  conversion_page: string | null;
  created_at: string;
  /** Stage 61. null: that form never asked. */
  business_role: BusinessRole | null;
  team_size: TeamSize | null;
  sorted_at: string | null;
  requalified_at: string | null;
  /** Stage 62. */
  business_type: BusinessType | null;
  business_type_other: string | null;
  website: string | null;
  phone_key: string | null;
  review_reason: string | null;
  reviewed_at: string | null;
  /** Stage 64. Added with an API key: nothing is ever sent to them, or about them, automatically. */
  quiet?: boolean;
  /** Stage 76. */
  list_id?: string | null;
  warm?: boolean;
  /** Stage 67. When they ticked the agreement to texts and emails. null: never, so they are never texted. */
  consent_at?: string | null;
  consent_page?: string | null;
  consent_text?: string | null;
  /** From their browser, for the hours we may text them. */
  time_zone?: string | null;
};

export const bookUrl = (lead: Pick<Lead, "booking_token">) => `${SITE_URL}/book/${lead.booking_token}`;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);
const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
export const isToken = (v: unknown): v is string => typeof v === "string" && TOKEN.test(v);

/** What our own page-view record says about how this visitor first arrived. Empty when nothing was recorded (tracking blocked, or an old browser). */
export async function firstTouch(admin: SupabaseClient, visitId: string | null) {
  const none = { first_source: null, first_referrer: null, utm_source: null, utm_medium: null, utm_campaign: null, utm_content: null, utm_term: null, fbclid: null, landing_page: null };
  if (!visitId) return none;
  const base = () => admin.from("page_views").select("path, source, referrer, utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid").eq("visit_id", visitId).order("viewed_at", { ascending: true }).order("id", { ascending: true }).limit(1);
  const [{ data: landing }, { data: sourced }] = await Promise.all([base().maybeSingle(), base().not("source", "is", null).maybeSingle()]);
  if (!landing) return none;
  return {
    first_source: (sourced?.source as string) ?? null,
    first_referrer: (sourced?.referrer as string) ?? null,
    utm_source: (sourced?.utm_source as string) ?? null,
    utm_medium: (sourced?.utm_medium as string) ?? null,
    utm_campaign: (sourced?.utm_campaign as string) ?? null,
    utm_content: (sourced?.utm_content as string) ?? null,
    utm_term: (sourced?.utm_term as string) ?? null,
    fbclid: (sourced?.fbclid as string) ?? null,
    landing_page: landing.path as string,
  };
}

/** Records the lead for an organization one of the public forms just created. The CRM records themselves are only read. */
export async function captureLead(
  admin: SupabaseClient,
  input: { orgId: string; origin: Lead["origin"]; fullName: string; email: string; companyName: string; visitId: unknown; page: unknown; phone?: string; answers?: Answers; /** Set when staff must decide about them first. */ reviewReason?: string | null; /** Where they came from, when we know it better than their first visit does. */ touch?: Partial<Record<"first_source" | "utm_source" | "utm_medium" | "utm_campaign" | "utm_content", string | null>>; quiet?: boolean; /** They ticked the agreement on this form. */ consent?: Consent | null; timeZone?: unknown; /** Stage 76: the outreach list they came from. `warm`: an AI added them as a lead. */ listId?: string | null; warm?: boolean }
): Promise<Lead> {
  const answers = input.answers ?? NO_ANSWERS;
  const visitId = isUuid(input.visitId) ? input.visitId : null;
  const [{ data: contact }, { data: opportunity }, touch] = await Promise.all([
    admin.from("contacts").select("id").eq("org_id", input.orgId).order("is_primary", { ascending: false }).limit(1).maybeSingle(),
    admin.from("opportunities").select("id").eq("org_id", input.orgId).limit(1).maybeSingle(),
    firstTouch(admin, visitId),
  ]);
  const { data, error } = await admin
    .from("leads")
    .insert({
      org_id: input.orgId,
      contact_id: contact?.id ?? null,
      opportunity_id: opportunity?.id ?? null,
      origin: input.origin,
      full_name: input.fullName,
      email: normalizeEmail(input.email),
      company_name: input.companyName,
      booking_token: newToken(),
      stop_token: newToken(),
      visit_id: visitId,
      business_role: answers.role,
      team_size: answers.teamSize,
      business_type: answers.businessType,
      business_type_other: answers.businessTypeOther,
      website: answers.website,
      phone_key: phoneKey(input.phone),
      review_reason: input.reviewReason ?? null,
      ...touch,
      ...(input.touch ? { utm_term: null, fbclid: null, ...input.touch } : {}),
      ...(input.quiet ? { quiet: true } : {}),
      ...(input.listId ? { list_id: input.listId } : {}),
      ...(input.warm ? { warm: true } : {}),
      ...consentColumns(input.consent),
      ...(isTimeZone(input.timeZone) ? { time_zone: input.timeZone } : {}),
      conversion_page: typeof input.page === "string" ? publicPath(input.page) : null,
    })
    .select("*")
    .single();
  if (error) throw error;
  // Stage 74: if they had started the form before, this is where it became a lead.
  const { error: startError } = await admin.from("form_starts").update({ finished_at: new Date().toISOString(), lead_id: data.id }).eq("org_id", input.orgId).is("finished_at", null);
  if (startError) console.error("[form] started form not closed:", startError.message);
  if (input.consent && contact) {
    const { error: contactError } = await admin.from("contacts").update(consentColumns(input.consent)).eq("id", contact.id);
    if (contactError) throw contactError;
  }
  await reconcileFunnel(admin);
  return data as Lead;
}

/** At most this many first replies to one address in a day, so the form can't be used to flood someone else's inbox. */
const MAX_REPLIES_PER_DAY = 5;

async function queueFirstReply(admin: SupabaseClient, lead: Lead, kind: string, content: EmailContent): Promise<string | null> {
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { count } = await admin
    .from("automated_emails")
    .select("id", { count: "exact", head: true })
    .eq("recipient", lead.email)
    .in("kind", ["instant_reply", "scan_result"])
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_REPLIES_PER_DAY) return null;
  return queueEmail(admin, {
    key: `${kind}:${lead.id}`,
    kind,
    audience: "visitor",
    to: lead.email,
    stopToken: lead.stop_token,
    orgId: lead.org_id,
    leadId: lead.id,
    opportunityId: lead.opportunity_id,
    content,
    expiresAt: new Date(Date.now() + 24 * 60 * 60_000),
  });
}

export const queueInstantReply = (admin: SupabaseClient, lead: Lead) =>
  queueFirstReply(admin, lead, "instant_reply", instantReply({ name: lead.full_name, company: lead.company_name, bookUrl: bookUrl(lead) }));

export const queueScanResult = (admin: SupabaseClient, lead: Lead, result: { score: number; band: string | null; weakest: { name: string; score: number; fix: string }[] }) =>
  queueFirstReply(admin, lead, "scan_result", scanResult({ name: lead.full_name, company: lead.company_name, bookUrl: bookUrl(lead), ...result }));

export async function getLeadByToken(admin: SupabaseClient, token: string): Promise<Lead | null> {
  if (!isToken(token)) return null;
  const { data, error } = await admin.from("leads").select("*").eq("booking_token", token).maybeSingle();
  if (error) throw error;
  return (data as Lead) ?? null;
}

/** The most recent lead for an address: someone who wrote in and later books from the plain /book page is still the same lead. */
export async function getLatestLeadByEmail(admin: SupabaseClient, email: string): Promise<Lead | null> {
  const { data, error } = await admin.from("leads").select("*").eq("email", normalizeEmail(email)).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return (data as Lead) ?? null;
}

export async function getLeadPhone(admin: SupabaseClient, lead: Lead): Promise<string | null> {
  if (!lead.contact_id) return null;
  const { data } = await admin.from("contacts").select("phone").eq("id", lead.contact_id).maybeSingle();
  return (data?.phone as string) || null;
}

/** Why an address gets no more follow-up: they asked, staff disqualified them, their own answer about their role did, or (from outreach) it bounced or reported us as spam. */
export type StopReason = "asked" | "disqualified" | "role" | "bounced" | "complained";

/** Ends follow-up, missed-call and proposal-reminder email to these addresses (see isStoppable). A stop the person asked for replaces any other reason, and nothing replaces it. */
export async function stopAddresses(admin: SupabaseClient, emails: string[], reason: StopReason = "asked"): Promise<void> {
  const rows = [...new Set(emails.map(normalizeEmail).filter(Boolean))].map((email) => ({ email, reason }));
  if (!rows.length) return;
  const { error } = await admin.from("email_stops").upsert(rows, { onConflict: "email", ignoreDuplicates: reason !== "asked" });
  if (error) throw error;
  if (reason !== "bounced" && reason !== "complained") return;
  // These are for good, so one we set ourselves, and could lift again, gives way.
  const { error: replaceError } = await admin.from("email_stops").update({ reason }).in("email", rows.map((r) => r.email)).in("reason", ["disqualified", "role"]);
  if (replaceError) throw replaceError;
}

/** Lifts stops we set ourselves. One the person asked for, or that a bounce or a spam report set, always stays. */
export async function liftStops(admin: SupabaseClient, emails: string[], reasons: Extract<StopReason, "disqualified" | "role">[]): Promise<void> {
  const { error } = await admin.from("email_stops").delete().in("email", emails.map(normalizeEmail)).in("reason", reasons);
  if (error) throw error;
}

/** The stop link: ends follow-up and missed-call email to the address behind the token (see isStoppable). Returns false for a token we don't know. */
export async function stopEmails(admin: SupabaseClient, token: string): Promise<boolean> {
  if (!isToken(token)) return false;
  const { data, error } = await admin.from("leads").select("email").eq("stop_token", token).maybeSingle();
  if (error) throw error;
  let email = data?.email as string | undefined;
  if (!email) {
    // The stop link in a proposal reminder, which may go to someone who never filled in a form.
    const { data: proposal, error: proposalError } = await admin.from("proposals").select("client_email").eq("stop_token", token).maybeSingle();
    if (proposalError) throw proposalError;
    email = (proposal?.client_email as string | null) ?? undefined;
  }
  if (!email) return false;
  await stopAddresses(admin, [email]);
  // Stage 67: the assistant's email conversations with this address end with it.
  const { data: leads, error: leadsError } = await admin.from("leads").select("id").eq("email", normalizeEmail(email));
  if (leadsError) throw leadsError;
  const { error: endError } = await admin.from("assistant_conversations").update({ status: "stopped", status_reason: "They used the stop link" }).eq("channel", "email").in("lead_id", (leads ?? []).map((l) => l.id as string));
  if (endError) throw endError;
  return true;
}

/** Their answer says they aren't a fit, and the deal hasn't been closed for it yet. */
export const isUnsorted = (lead: Pick<Lead, "business_role" | "sorted_at">): boolean => isQualified(lead.business_role) === false && !lead.sorted_at;

/** Flagged for staff and not decided yet. Until then no email, reminder or follow-up goes to them. */
export const needsReview = (lead: Pick<Lead, "review_reason" | "reviewed_at">): boolean => Boolean(lead.review_reason) && !lead.reviewed_at;

/** A requalified or approved lead starts the follow-ups over, counted from that day. */
export const followUpStart = (lead: Pick<Lead, "created_at" | "requalified_at">): string => lead.requalified_at ?? lead.created_at;

/** Their bookings: made for this lead, or since then with the same address. No address matches nobody else's. */
export const bookedBy = (lead: Pick<Lead, "id" | "email" | "created_at">): string => `lead_id.eq.${lead.id}${lead.email ? `,and(visitor_email.eq."${lead.email.replace(/["\\]/g, "")}",created_at.gte."${lead.created_at}")` : ""}`;

/**
 * Whether the no-booking follow-ups still apply. They end the moment the
 * lead books, uses the stop link, sends a newer form, or the opportunity
 * leaves Lead and Assessment finished (won, lost, parked, or being worked).
 */
export async function isStillWaiting(admin: SupabaseClient, lead: Lead): Promise<boolean> {
  if (!lead.opportunity_id || lead.quiet || isUnsorted(lead) || needsReview(lead)) return false;
  const [opportunity, newer, booked, stopped] = await Promise.all([
    admin.from("opportunities").select("stage").eq("id", lead.opportunity_id).maybeSingle(),
    admin.from("leads").select("id", { count: "exact", head: true }).eq("email", lead.email).neq("email", "").gt("created_at", lead.created_at),
    admin.from("call_bookings").select("id", { count: "exact", head: true }).or(bookedBy(lead)),
    hasStopped(admin, lead.email),
  ]);
  for (const r of [opportunity, newer, booked]) if (r.error) throw r.error;
  return FOLLOW_UP_STAGES.includes(opportunity.data?.stage as string) && !newer.count && !booked.count && !stopped;
}
