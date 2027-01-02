import type { SupabaseClient } from "@supabase/supabase-js";
import { findStarted, type Before } from "@/modules/leadForm/starts";
import { contactRoleFor, industryFrom, type Answers } from "@/modules/qualify/rules";

export type ContactInquiryInput = {
  fullName: string;
  email: string;
  phone: string;
  companyName: string;
  revenueRange: string;
  employeeCount: number | null;
  biggestProblem: string;
  whatTheyWantBuilt: string;
  timeline: string;
  /** Left out by the forms that don't ask. */
  answers?: Answers;
  /** Where it came from, when it wasn't a form on the site: "outreach", "webhook", "api", "phone call". */
  source?: string;
  /** Stage 74: their browser's own name for the form, so finishing it lands on the record it was started on. */
  startToken?: string | null;
  /** Saved halfway: they haven't sent anything. */
  unfinished?: boolean;
};

const UNFINISHED = " — Started, did not finish";
type Records = { org: Record<string, unknown>; contact: Record<string, unknown>; record: Record<string, unknown> };

/** Every field of a form, in the column it belongs to. */
function recordsOf(input: ContactInquiryInput): Records {
  const { answers, source } = input;
  return {
    org: {
      name: input.companyName,
      industry: answers ? industryFrom(answers) : null,
      website: answers?.website ?? null,
      employee_count_estimate: input.employeeCount,
      source: source ?? "website",
      business_role: answers?.role ?? null,
      team_size: answers?.teamSize ?? null,
      notes: input.revenueRange ? `Revenue range (self-reported via Contact form): ${input.revenueRange}` : null,
    },
    contact: {
      full_name: input.fullName,
      email: input.email || null,
      phone: input.phone || null,
      contact_role: contactRoleFor(answers?.role ?? null),
      business_role: answers?.role ?? null,
      team_size: answers?.teamSize ?? null,
    },
    record: {
      name: input.unfinished ? `${input.companyName}${UNFINISHED}` : source === "webhook" || source === "api" || source === "website chat" || source === "phone call" ? input.companyName : `${input.companyName} — Website Inquiry`,
      source: source ?? "website",
      pain_points: input.biggestProblem || null,
      business_goals: input.whatTheyWantBuilt || null,
      notes: input.timeline ? `Timeline: ${input.timeline}` : null,
      next_action: input.unfinished ? null : source === "webhook" || source === "api" || source === "phone call" ? "Follow up on this lead" : "Follow up on website inquiry",
    },
  };
}

/** Adds a business with its contact and its place in the pipeline. */
export async function addBusiness(admin: SupabaseClient, input: ContactInquiryInput): Promise<{ organizationId: string }> {
  const r = recordsOf(input);
  const { data: org, error: orgError } = await admin.from("organizations").insert({ ...r.org, type: "prospect", status: "active" }).select("id").single();
  if (orgError) throw orgError;
  const { data: contact, error: contactError } = await admin.from("contacts").insert({ ...r.contact, org_id: org.id, is_primary: true }).select("id").single();
  if (contactError) throw contactError;
  const { error: opportunityError } = await admin.from("opportunities").insert({ ...r.record, org_id: org.id, primary_contact_id: contact.id, stage: "lead" });
  if (opportunityError) throw opportunityError;
  return { organizationId: org.id as string };
}

/** Brings the record of a started form up to date with what they typed since. What staff wrote on it stays: a field changes only while it is empty or still holds their own earlier answer. */
export async function updateStarted(admin: SupabaseClient, at: Before, input: ContactInquiryInput): Promise<void> {
  const next = recordsOf(input);
  const was = at.form ? recordsOf(at.form) : null;
  await Promise.all(([["organizations", at.orgId, "org"], ["contacts", at.contactId, "contact"], ["opportunities", at.opportunityId, "record"]] as const).map(async ([table, id, key]) => {
    const { data: now, error } = await admin.from(table).select("*").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!now) return;
    const change = Object.fromEntries(Object.entries(next[key]).filter(([k, v]) => v !== null && v !== now[k] && ((now[k] ?? null) === null || (was && now[k] === was[key][k]))));
    // Sent after all, from another browser: only the words "did not finish" have to go.
    if (key === "record" && !input.unfinished && String(now.name).endsWith(UNFINISHED)) change.name = `${String(now.name).slice(0, -UNFINISHED.length)} — Website Inquiry`;
    if (!Object.keys(change).length) return;
    const { error: saveError } = await admin.from(table).update(change).eq("id", id);
    if (saveError) throw saveError;
  }));
}

/**
 * The funnel entry (Stage 18 requirement 6): a form becomes a business, a contact and a pipeline record. Runs from
 * public pages with the admin client. Stage 74: someone who started the form before and left gets no second business.
 */
export async function submitContactInquiry(admin: SupabaseClient, input: ContactInquiryInput): Promise<{ organizationId: string }> {
  const started = await findStarted(admin, { token: input.startToken, email: input.email, phone: input.phone });
  if (!started) return addBusiness(admin, input);
  await updateStarted(admin, started, input);
  return { organizationId: started.orgId };
}
