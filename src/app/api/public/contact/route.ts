import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { deliverEmail } from "@/modules/automation/email";
import { captureLead, queueInstantReply, type Lead } from "@/modules/automation/leads";
import { sortLead } from "@/modules/opportunities/disqualify";
import { STAGE_LABELS, type PipelineStage } from "@/modules/opportunities/labels";
import { queueReviewAlert } from "@/modules/opportunities/review";
import { leadFacts } from "@/modules/qualify/leadFacts";
import { adLineFor, attachForm, findRepeat } from "@/modules/qualify/repeat";
import { isQualified, readAnswers } from "@/modules/qualify/rules";
import { submitContactInquiry } from "@/modules/marketing/data";
import { notifyNewLead } from "@/modules/marketing/notify";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);

  const fullName = typeof body?.fullName === "string" ? body.fullName.trim() : "";
  const companyName = typeof body?.companyName === "string" ? body.companyName.trim() : "";
  const email = typeof body?.email === "string" ? body.email.trim() : "";
  if (!fullName || !companyName) {
    return NextResponse.json({ error: "Name and company name are required." }, { status: 400 });
  }
  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "A valid email is required." }, { status: 400 });
  }

  const read = readAnswers(body, fullName, companyName);
  if ("problem" in read) return NextResponse.json({ error: read.problem }, { status: 400 });
  const { answers } = read;
  const qualified = isQualified(answers.role);

  const field = (key: string) => (typeof body?.[key] === "string" ? body[key].trim() : "");
  const input = { fullName, email, phone: field("phone"), companyName, revenueRange: field("revenueRange"), employeeCount: null, biggestProblem: field("biggestProblem"), whatTheyWantBuilt: field("whatTheyWantBuilt"), timeline: field("timeline"), answers };

  const admin = createAdminClient();
  const origin = new URL(request.url).origin;
  /** `newLead` is the one thing the page may report to the ad tags. `assessmentToken` only lets this browser go on to the free assessment. */
  const answer = (a: { booking?: { token: string; needsPhone: boolean } | null; assessmentToken: string | null; canBook: boolean; newLead: boolean }) => NextResponse.json({ data: { booking: null, qualified, ...a } });
  try {
    const repeat = await findRepeat(admin, { email, phone: input.phone, role: answers.role });

    if (repeat.decision === "attach") {
      const message = [input.biggestProblem && `Slowing them down: ${input.biggestProblem}`, input.whatTheyWantBuilt && `Wants built: ${input.whatTheyWantBuilt}`, input.revenueRange && `Revenue range: ${input.revenueRange}`, input.timeline && `Timeline: ${input.timeline}`].filter(Boolean).join("\n");
      const submission = await attachForm(admin, repeat.lead, { origin: "contact_form", fullName, companyName, email, phone: input.phone, answers, message, visitId: body?.visitId });
      const open = qualified !== false && repeat.state === "live";
      if (open) await notifyNewLead(input, `${origin}/organizations/${repeat.lead.org_id}`, await adLineFor(admin, repeat.lead), { stage: STAGE_LABELS[repeat.stage as PipelineStage] ?? null });
      // Never the lead's own private link: whoever typed this address may not be them.
      return answer({ assessmentToken: submission.token, canBook: open, newLead: false });
    }

    const { organizationId } = await submitContactInquiry(admin, input);
    // Stage 50 — the lead record and the automatic reply. The inquiry is already saved, so a problem here never reaches the visitor.
    let lead: Lead | null = null;
    try {
      lead = await captureLead(admin, { orgId: organizationId, origin: "contact_form", fullName, email, companyName, phone: input.phone, visitId: body?.visitId, page: body?.page, answers, reviewReason: repeat.reviewReason });
    } catch (err) {
      console.error("[automation] contact lead not captured:", err instanceof Error ? err.message : err);
    }
    const review = repeat.decision === "review";
    // Not qualified: saved and sorted, with no alert and no email. Waiting for review: one alert, and nothing to them.
    if (qualified !== false && !(review && lead)) await notifyNewLead(input, `${origin}/organizations/${organizationId}`, await adLineFor(admin, lead));
    if (lead) {
      try {
        const emailId = review ? await queueReviewAlert(admin, lead, leadFacts(input, await adLineFor(admin, lead))) : qualified === false ? null : await queueInstantReply(admin, lead);
        if (emailId) after(() => deliverEmail(admin, emailId));
        await sortLead(admin, lead);
      } catch (err) {
        console.error("[automation] contact lead not finished:", err instanceof Error ? err.message : err);
      }
    }
    const canBook = qualified !== false && !review;
    return answer({ booking: lead && canBook ? { token: lead.booking_token, needsPhone: !input.phone } : null, assessmentToken: lead?.booking_token ?? null, canBook, newLead: qualified === true && !review });
  } catch (err) {
    console.error("[automation] contact form not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Something went wrong submitting the form. Please try again." }, { status: 500 });
  }
}
