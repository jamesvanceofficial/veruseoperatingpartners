import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { deliverEmail } from "@/modules/automation/email";
import { isToken } from "@/modules/automation/leads";
import { oneAtATime } from "@/modules/leadForm/starts";
import { readRefQuietly } from "@/modules/outreach/state";
import { takeLead } from "@/modules/qualify/intake";
import { AGREEMENT_MISSED, readConsent } from "@/modules/qualify/consent";
import { readAnswers } from "@/modules/qualify/rules";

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

  const consent = readConsent(body);
  if (!consent) return NextResponse.json({ error: AGREEMENT_MISSED }, { status: 400 });

  const field = (key: string) => (typeof body?.[key] === "string" ? body[key].trim() : "");
  const phone = field("phone");
  const startToken = isToken(body?.startToken) ? body.startToken : null;
  const admin = createAdminClient();
  try {
    const ref = await readRefQuietly(admin, request);
    const { lead, submission, qualified, review, canBook, emailId } = await oneAtATime(startToken, async () => takeLead(
      admin,
      { fullName, email, phone, companyName, revenueRange: field("revenueRange"), employeeCount: null, biggestProblem: field("biggestProblem"), whatTheyWantBuilt: field("whatTheyWantBuilt"), timeline: field("timeline"), answers: read.answers, startToken },
      { origin: "contact_form", siteOrigin: new URL(request.url).origin, visitId: body?.visitId, page: body?.page, ref, consent, timeZone: body?.timeZone, later: after }
    ));
    if (emailId) after(() => deliverEmail(admin, emailId));
    // `newLead` is the one thing the page may report to the ad tags. `assessmentToken` only lets this browser go on to the free assessment.
    // Someone who already was a lead never gets that lead's own private link: whoever typed this address may not be them.
    return NextResponse.json({
      data: submission
        ? { booking: null, qualified, assessmentToken: submission.token, canBook, newLead: false }
        : { booking: lead && canBook ? { token: lead.booking_token, needsPhone: !phone } : null, qualified, assessmentToken: lead?.booking_token ?? null, canBook, newLead: qualified === true && !review },
    });
  } catch (err) {
    console.error("[automation] contact form not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Something went wrong submitting the form. Please try again." }, { status: 500 });
  }
}
