import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { deliverEmail } from "@/modules/automation/email";
import { captureLead, queueInstantReply } from "@/modules/automation/leads";
import { sortLead } from "@/modules/opportunities/disqualify";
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

  // Stage 61 — the hero form asks role and team size; the longer /contact form doesn't.
  const read = readAnswers(body, fullName, companyName);
  if ("problem" in read) return NextResponse.json({ error: read.problem }, { status: 400 });
  const { answers } = read;
  const qualified = isQualified(answers.role);

  const employeeCountRaw = body?.employeeCount;
  const employeeCount =
    employeeCountRaw === undefined || employeeCountRaw === null || employeeCountRaw === "" ? null : Number(employeeCountRaw);

  const input = {
    fullName,
    email,
    phone: typeof body?.phone === "string" ? body.phone.trim() : "",
    companyName,
    website: typeof body?.website === "string" ? body.website.trim() : "",
    industry: typeof body?.industry === "string" ? body.industry.trim() : "",
    revenueRange: typeof body?.revenueRange === "string" ? body.revenueRange.trim() : "",
    employeeCount: Number.isFinite(employeeCount) ? employeeCount : null,
    biggestProblem: typeof body?.biggestProblem === "string" ? body.biggestProblem.trim() : "",
    whatTheyWantBuilt: typeof body?.whatTheyWantBuilt === "string" ? body.whatTheyWantBuilt.trim() : "",
    timeline: typeof body?.timeline === "string" ? body.timeline.trim() : "",
    answers,
  };

  const admin = createAdminClient();
  try {
    const result = await submitContactInquiry(admin, input);
    const origin = new URL(request.url).origin;
    // Not qualified: saved and sorted, with no alert and no email.
    if (qualified !== false) await notifyNewLead(input, `${origin}/organizations/${result.organizationId}`);

    // Stage 50 — the lead record and the automatic reply. The inquiry is already saved, so a problem here never reaches the visitor.
    let booking: { token: string; needsPhone: boolean } | null = null;
    try {
      const lead = await captureLead(admin, { orgId: result.organizationId, origin: "contact_form", fullName, email, companyName, visitId: body?.visitId, page: body?.page, answers });
      booking = { token: lead.booking_token, needsPhone: !input.phone };
      const emailId = qualified === false ? null : await queueInstantReply(admin, lead);
      if (emailId) after(() => deliverEmail(admin, emailId));
      await sortLead(admin, lead);
    } catch (err) {
      console.error("[automation] contact lead not captured:", err instanceof Error ? err.message : err);
    }
    return NextResponse.json({ data: { ...result, booking, qualified } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Something went wrong submitting the form.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
