// Server-only. Stage 62: a lead that was turned away before and now says they own or run the business.
// Staff approve it here, or disqualify it with the usual button.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAssessmentReport } from "@/modules/assessments/data";
import { FIRST_FIX, weakestAreas } from "@/modules/assessments/freeAssessment";
import { queueEmail } from "@/modules/automation/email";
import { liftStops, needsReview, queueInstantReply, queueScanResult, type Lead } from "@/modules/automation/leads";
import { staffLeadReview } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { DisqualifyError } from "./disqualify";

/** The one alert about it. Its key is the lead, so it can never go out twice. */
export const queueReviewAlert = (admin: SupabaseClient, lead: Lead, facts: [string, string][]): Promise<string | null> =>
  queueEmail(admin, {
    key: `staff_lead_review:${lead.id}`,
    kind: "staff_lead_review",
    audience: "staff",
    orgId: lead.org_id,
    leadId: lead.id,
    opportunityId: lead.opportunity_id,
    content: staffLeadReview({ company: lead.company_name, why: lead.review_reason ?? "", facts, url: `${SITE_URL}/organizations/${lead.org_id}` }),
    expiresAt: new Date(Date.now() + 3 * 24 * 60 * 60_000),
  });

/** From here on it is a normal qualified lead: the first email any lead gets, then the follow-ups, counted from today. Returns that email, to send. */
export async function approveLead(admin: SupabaseClient, leadId: string): Promise<{ emailId: string | null }> {
  const { data, error } = await admin.from("leads").select("*").eq("id", leadId).maybeSingle();
  if (error) throw error;
  if (!data) throw new DisqualifyError("That lead is no longer there. Reload the page.");
  if (!needsReview(data as Lead)) throw new DisqualifyError("This lead has already been reviewed. Reload the page.");
  // The stops first: until the flag is off nothing is sent anyway, and a failure here leaves the button in place.
  if (data.email) await liftStops(admin, [data.email as string], ["role", "disqualified"]);
  const now = new Date().toISOString();
  const { data: approved, error: saveError } = await admin.from("leads").update({ reviewed_at: now, requalified_at: now, sorted_at: now }).eq("id", leadId).is("reviewed_at", null).select("*");
  if (saveError) throw saveError;
  if (!approved?.length) throw new DisqualifyError("This lead has already been reviewed. Reload the page.");
  try {
    return { emailId: await queueFirstEmail(admin, approved[0] as Lead) };
  } catch (err) {
    // Approved all the same: the follow-ups run from here.
    console.error("[pipeline] first email not queued after approval:", err instanceof Error ? err.message : JSON.stringify(err));
    return { emailId: null };
  }
}

async function queueFirstEmail(admin: SupabaseClient, lead: Lead): Promise<string | null> {
  // A caller left a number and no address.
  if (!lead.email) return null;
  const { data, error } = await admin.from("assessments").select("id").eq("org_id", lead.org_id).eq("assessment_type", "quick_scan").eq("status", "completed").order("completed_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  const report = data ? await getAssessmentReport(admin, data.id as string) : null;
  if (!report) return queueInstantReply(admin, lead);
  return queueScanResult(admin, lead, {
    score: Math.round(report.assessment.enterprise_score ?? 0),
    band: report.bandLabel,
    weakest: weakestAreas(report.categoryScores).map((c) => ({ name: c.categoryName, score: c.rawScore, fix: FIRST_FIX[c.categoryName] ?? "" })),
  });
}
