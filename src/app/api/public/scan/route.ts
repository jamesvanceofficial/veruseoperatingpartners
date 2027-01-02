import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { FIRST_FIX, weakestAreas } from "@/modules/assessments/freeAssessment";
import { deliverEmail } from "@/modules/automation/email";
import { captureLead, getLeadByToken, getLeadPhone, needsReview, queueScanResult, type Lead } from "@/modules/automation/leads";
import { optInQuietly, readRefQuietly, touchOf } from "@/modules/outreach/state";
import { isTurnedAway, sortLead } from "@/modules/opportunities/disqualify";
import { queueReviewAlert } from "@/modules/opportunities/review";
import { leadFacts } from "@/modules/qualify/leadFacts";
import { adLineFor, answersOf, attachForm, findRepeat, getSubmission, type Submission } from "@/modules/qualify/repeat";
import { AGREEMENT_MISSED, readConsent } from "@/modules/qualify/consent";
import { isQualified, readAnswers } from "@/modules/qualify/rules";
import { reconcileFunnel } from "@/modules/marketingOps/reconcile";
import { finishDraft } from "@/modules/assessments/drafts";
import { getQuestionsForType, submitQuickScan } from "@/modules/assessments/data";
import { notifyQuickScanCompleted } from "@/modules/assessments/notify";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const admin = createAdminClient();

  // Stage 52 — sent from /start's hero form: the lead that form just created.
  // The result attaches to it, and its details are the ones on file.
  let known: Lead | null = null;
  // Stage 62 — someone who already was a lead: the form they just sent is kept with it, and this result joins that lead too.
  let again: Submission | null = null;
  if (typeof body?.leadToken === "string") {
    try {
      const lead = await getLeadByToken(admin, body.leadToken);
      if (lead && ["contact_form", "chat"].includes(lead.origin) && lead.org_id) known = lead;
      else if (!lead) {
        const repeat = await getSubmission(admin, body.leadToken);
        if (repeat) [known, again] = [repeat.lead, repeat.submission];
      }
    } catch (err) {
      console.error("[automation] carried lead not read:", err instanceof Error ? err.message : err);
    }
  }

  const onFile = again ?? known;
  const fullName = onFile?.full_name ?? (typeof body?.full_name === "string" ? body.full_name.trim() : "");
  const companyName = onFile?.company_name ?? (typeof body?.company_name === "string" ? body.company_name.trim() : "");
  const email = onFile?.email ?? (typeof body?.email === "string" ? body.email.trim() : "");
  const phone = again ? (again.phone ?? "") : known ? ((await getLeadPhone(admin, known).catch(() => null)) ?? "") : typeof body?.phone === "string" ? body.phone.trim() : "";
  if (!fullName || !companyName) {
    return NextResponse.json({ error: "Name and company name are required." }, { status: 400 });
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }

  // Stage 61 — a carried-over lead answered these on the form it came from.
  const read = onFile ? { answers: answersOf(onFile) } : readAnswers(body, fullName, companyName);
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

  // Stage 67 — the contact step sends its own form now. Only a page still open from before that has no box to tick, and records no agreement.
  const consent = readConsent(body);
  if (!onFile && body?.agreed !== undefined && !consent) return NextResponse.json({ error: AGREEMENT_MISSED }, { status: 400 });

  const revenueRange = typeof body?.revenue_range === "string" ? body.revenue_range.trim() : "";
  try {
    // A form of its own (nothing carried over): is this someone we already have?
    const repeat = known ? null : await findRepeat(admin, { email, phone, role: qualifying.role });
    if (repeat?.decision === "attach") {
      known = repeat.lead;
      again = await attachForm(admin, known, { origin: "quick_scan", fullName, companyName, email, phone, answers: qualifying, message: revenueRange ? `Revenue range: ${revenueRange}` : "", visitId: body?.visitId, consent });
    }
    const review = repeat?.decision === "review";
    // Stage 64 — they came through an outreach email.
    const ref = await readRefQuietly(admin, request);

    const result = await submitQuickScan(admin, { fullName, email, phone, companyName, revenueRange, answers, qualifying }, known ? { orgId: known.org_id, opportunityId: known.opportunity_id } : undefined);

    if (typeof body?.leadToken === "string") await finishDraft(admin, body.leadToken).catch((err) => console.error("[assessment] saved answers not closed:", err instanceof Error ? err.message : JSON.stringify(err)));

    // Not qualified, waiting for review, or disqualified by staff since: they see their result, and nothing is sent to them.
    const turnedAway = qualified === false || review || (known ? await isTurnedAway(admin, known) : false);

    const origin = new URL(request.url).origin;
    // Stage 50 — the lead record and the emailed result. The scan is already saved, so a problem here never reaches the visitor.
    let lead = known;
    try {
      if (known) await reconcileFunnel(admin); // captureLead does this for a new lead
      else {
        const { data: assessment, error } = await admin.from("assessments").select("org_id").eq("id", result.assessmentId).single();
        if (error) throw error;
        lead = await captureLead(admin, { orgId: assessment.org_id as string, origin: "quick_scan", fullName, email, companyName, phone, visitId: body?.visitId, page: body?.page, answers: qualifying, reviewReason: repeat?.reviewReason, consent, touch: ref ? touchOf(ref) : undefined, listId: ref?.listId });
      }
      await optInQuietly(admin, ref, lead);
    } catch (err) {
      console.error("[automation] scan lead not captured:", err instanceof Error ? err.message : err);
    }

    const person = { fullName, companyName, email, phone, answers: qualifying };
    const ad = await adLineFor(admin, lead);
    const topBottleneck = [...result.categoryScores].sort((a, b) => a.bottleneckRank - b.bottleneckRank)[0] ?? null;
    // A lead waiting for review gets its own alert instead. If its record couldn't be saved, this one is all there is.
    if (!turnedAway || (review && !lead)) await notifyQuickScanCompleted({
      ...person,
      ad,
      enterpriseScore: result.enterpriseScore,
      bandLabel: result.bandLabel,
      topBottleneckCategory: topBottleneck?.categoryName ?? null,
      assessmentUrl: `${origin}/business-assessments/${result.assessmentId}`,
    });

    if (lead) {
      try {
        const emailId = !known && needsReview(lead)
          ? await queueReviewAlert(admin, lead, [...leadFacts(person, ad), ["Assessment score", `${Math.round(result.enterpriseScore)}/100`]])
          : // The email carries the lead's private booking link, so it only ever goes out for the address it belongs to.
            turnedAway || email.toLowerCase() !== lead.email
            ? null
            : await queueScanResult(admin, lead, {
                score: Math.round(result.enterpriseScore),
                band: result.bandLabel,
                weakest: weakestAreas(result.categoryScores).map((c) => ({ name: c.categoryName, score: c.rawScore, fix: FIRST_FIX[c.categoryName] ?? "" })),
              });
        if (emailId) after(() => deliverEmail(admin, emailId));
        if (!known) await sortLead(admin, lead);
      } catch (err) {
        console.error("[automation] scan lead not finished:", err instanceof Error ? err.message : err);
      }
    }
    // Stage 53 — the lead's private booking link, for "Book your free results call". Never for a repeat form: whoever typed this address may not be them.
    const bookingToken = turnedAway || again ? null : (lead?.booking_token ?? null);
    return NextResponse.json({ data: { ...result, bookingToken, canBook: !turnedAway, qualified, newLead: qualified === true && !known && !review } });
  } catch (err) {
    console.error("[automation] scan not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Something went wrong submitting your assessment. Please try again." }, { status: 500 });
  }
}
