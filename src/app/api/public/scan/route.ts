import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { FIRST_FIX, weakestAreas } from "@/modules/assessments/freeAssessment";
import { deliverEmail } from "@/modules/automation/email";
import { captureLead, getLeadByToken, getLeadPhone, queueScanResult, type Lead } from "@/modules/automation/leads";
import { isTurnedAway, sortLead } from "@/modules/opportunities/disqualify";
import { isQualified, readAnswers } from "@/modules/qualify/rules";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { getQuestionsForType, submitQuickScan } from "@/modules/assessments/data";
import { notifyQuickScanCompleted } from "@/modules/assessments/notify";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const admin = createAdminClient();

  // Stage 52 — sent from /start's hero form: the lead that form just created.
  // The result attaches to it, and its details are the ones on file.
  let known: Lead | null = null;
  if (typeof body?.leadToken === "string") {
    try {
      const lead = await getLeadByToken(admin, body.leadToken);
      if (lead?.origin === "contact_form" && lead.org_id) known = lead;
    } catch (err) {
      console.error("[automation] carried lead not read:", err instanceof Error ? err.message : err);
    }
  }

  const fullName = known?.full_name ?? (typeof body?.full_name === "string" ? body.full_name.trim() : "");
  const companyName = known?.company_name ?? (typeof body?.company_name === "string" ? body.company_name.trim() : "");
  const email = known?.email ?? (typeof body?.email === "string" ? body.email.trim() : "");
  const phone = known ? ((await getLeadPhone(admin, known).catch(() => null)) ?? "") : typeof body?.phone === "string" ? body.phone.trim() : "";
  if (!fullName || !companyName) {
    return NextResponse.json({ error: "Name and company name are required." }, { status: 400 });
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }

  // Stage 61 — a carried-over lead answered these on the form it came from.
  const read = known ? { answers: { role: known.business_role, teamSize: known.team_size } } : readAnswers(body, fullName, companyName);
  if ("problem" in read) return NextResponse.json({ error: read.problem }, { status: 400 });
  const qualifying = read.answers;
  const qualified = isQualified(qualifying.role);

  const rawAnswers: unknown[] = Array.isArray(body?.answers) ? body.answers : [];
  const answers: { questionId: string; value: number | null; notApplicable: boolean }[] = rawAnswers
    .map((a: unknown) => (a && typeof a === "object" ? (a as Record<string, unknown>) : null))
    .filter((a: Record<string, unknown> | null): a is Record<string, unknown> => a !== null)
    .map((a: Record<string, unknown>) => ({
      questionId: String(a.question_id ?? ""),
      value: a.not_applicable === true ? null : Number(a.value),
      notApplicable: a.not_applicable === true,
    }));

  const quickScanQuestions = await getQuestionsForType(admin, "quick_scan");
  const validIds = new Set(quickScanQuestions.map((q) => q.id));

  if (
    answers.length !== quickScanQuestions.length ||
    answers.some(
      (a) => !validIds.has(a.questionId) || (!a.notApplicable && (!Number.isInteger(a.value) || (a.value as number) < 0 || (a.value as number) > 3))
    )
  ) {
    return NextResponse.json({ error: "All questions must be answered." }, { status: 400 });
  }

  try {
    const result = await submitQuickScan(admin, {
      fullName,
      email,
      phone,
      companyName,
      industry: typeof body?.industry === "string" ? body.industry.trim() : "",
      revenueRange: typeof body?.revenue_range === "string" ? body.revenue_range.trim() : "",
      answers,
      qualifying,
    }, known ? { orgId: known.org_id, opportunityId: known.opportunity_id } : undefined);

    // Not qualified, or disqualified by staff since: they see their result, and nothing is sent to anyone.
    const turnedAway = known ? await isTurnedAway(admin, known) : qualified === false;

    const origin = new URL(request.url).origin;
    const topBottleneck = [...result.categoryScores].sort((a, b) => a.bottleneckRank - b.bottleneckRank)[0] ?? null;
    if (!turnedAway) await notifyQuickScanCompleted({
      answers: qualifying,
      companyName,
      fullName,
      email,
      phone,
      enterpriseScore: result.enterpriseScore,
      bandLabel: result.bandLabel,
      topBottleneckCategory: topBottleneck?.categoryName ?? null,
      assessmentUrl: `${origin}/business-assessments/${result.assessmentId}`,
    });

    // Stage 53 — the lead's private booking link, for "Book your free results call".
    let bookingToken: string | null = null;
    // Stage 50 — the lead record and the emailed result. The scan is already saved, so a problem here never reaches the visitor.
    try {
      const { data: assessment, error } = await admin.from("assessments").select("org_id").eq("id", result.assessmentId).single();
      if (error) throw error;
      // A carried-over lead is not a new one: no second lead, no second set of follow-ups.
      const lead = known ?? await captureLead(admin, { orgId: assessment.org_id as string, origin: "quick_scan", fullName, email, companyName, visitId: body?.visitId, page: body?.page, answers: qualifying });
      if (known) await reconcileFunnel(admin); // captureLead does this for a new lead
      if (!turnedAway) bookingToken = lead.booking_token;
      const emailId = turnedAway ? null : await queueScanResult(admin, lead, {
        score: Math.round(result.enterpriseScore),
        band: result.bandLabel,
        weakest: weakestAreas(result.categoryScores).map((c) => ({ name: c.categoryName, score: c.rawScore, fix: FIRST_FIX[c.categoryName] ?? "" })),
      });
      if (emailId) after(() => deliverEmail(admin, emailId));
      if (!known) await sortLead(admin, lead);
    } catch (err) {
      console.error("[automation] scan lead not captured:", err instanceof Error ? err.message : err);
    }
    return NextResponse.json({ data: { ...result, bookingToken, canBook: !turnedAway, qualified } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong submitting your assessment.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
