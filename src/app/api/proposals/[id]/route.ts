import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { emptyToNull } from "@/shared/format";
import { BUILD_TIER_INFO, SUPPORT_TIER_INFO } from "@/modules/assessments/buildTiers";
import { finishAnswer } from "@/modules/proposals/afterAnswer";
import { cleanPaymentLink } from "@/modules/proposals/paymentLink";
import { deleteProposal, markProposalSent, ProposalError, recordProposalAcceptance, recordProposalDecline, returnProposalToDraft, updateProposal } from "@/modules/proposals/data";
import { COUNT_RANGE, PERCENT_RANGE } from "@/modules/proposals/paymentPlan";
import { isPlatform, MAX_PLATFORMS } from "@/modules/proposals/platformProof";
import { PROPOSAL_STATUSES, PAYMENT_TERMS } from "@/modules/proposals/types";
import { amount, day, firstProblem, text } from "@/shared/validate";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const problem = firstProblem(body, {
    companyName: text("Company name"),
    proposalDate: day("Proposal date", { required: true }),
    buildPrice: amount("Build price"),
    firstYearValue: amount("Combined first-year value"),
    validUntil: day("Valid until"),
    depositPercent: amount("The deposit percent", { ...PERCENT_RANGE, whole: true, required: true }),
    paymentCount: amount("The number of monthly payments", { ...COUNT_RANGE, whole: true, required: true }),
  });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });

  const patch: Parameters<typeof updateProposal>[2] = {};
  if (body?.companyName !== undefined) patch.companyName = String(body.companyName).trim();
  if (body?.proposalDate !== undefined) patch.proposalDate = body.proposalDate;
  if (body?.constraintsText !== undefined) patch.constraintsText = emptyToNull(body.constraintsText);
  if (body?.recommendationText !== undefined) patch.recommendationText = emptyToNull(body.recommendationText);
  if (body?.scopeOfWorkText !== undefined) patch.scopeOfWorkText = emptyToNull(body.scopeOfWorkText);
  if (body?.includedText !== undefined) patch.includedText = emptyToNull(body.includedText);
  if (body?.excludedText !== undefined) patch.excludedText = emptyToNull(body.excludedText);
  if (body?.timelineText !== undefined) patch.timelineText = emptyToNull(body.timelineText);
  if (body?.buildPrice !== undefined) patch.buildPrice = body.buildPrice === "" ? null : Number(body.buildPrice);
  if (body?.paymentTerms !== undefined) {
    if (!PAYMENT_TERMS.includes(body.paymentTerms)) return NextResponse.json({ error: "Choose a payment plan." }, { status: 400 });
    patch.paymentTerms = body.paymentTerms;
  }
  if (body?.depositPercent !== undefined) patch.depositPercent = Number(body.depositPercent);
  if (body?.paymentCount !== undefined) patch.paymentCount = Number(body.paymentCount);
  if (body?.validUntil !== undefined) patch.validUntil = body.validUntil || null;
  if (body?.platforms !== undefined) {
    if (!Array.isArray(body.platforms) || body.platforms.length > MAX_PLATFORMS || !body.platforms.every(isPlatform)) return NextResponse.json({ error: `Choose up to ${MAX_PLATFORMS} platforms from the list.` }, { status: 400 });
    patch.platforms = [...new Set<string>(body.platforms)];
  }
  if (body?.supportPriceLabel !== undefined) patch.supportPriceLabel = emptyToNull(body.supportPriceLabel);
  if (body?.firstYearValue !== undefined) patch.firstYearValue = body.firstYearValue === "" ? null : Number(body.firstYearValue);
  if (body?.investmentNotes !== undefined) patch.investmentNotes = emptyToNull(body.investmentNotes);
  if (body?.verusResponsibilitiesText !== undefined) patch.verusResponsibilitiesText = emptyToNull(body.verusResponsibilitiesText);
  if (body?.clientResponsibilitiesText !== undefined) patch.clientResponsibilitiesText = emptyToNull(body.clientResponsibilitiesText);
  if (body?.nextStepsText !== undefined) patch.nextStepsText = emptyToNull(body.nextStepsText);
  if (body?.callNotesText !== undefined) patch.callNotesText = emptyToNull(body.callNotesText);
  if (body?.buildTier !== undefined) {
    if (!Object.hasOwn(BUILD_TIER_INFO, body.buildTier)) return NextResponse.json({ error: "Choose a build size." }, { status: 400 });
    patch.buildTier = body.buildTier;
  }
  if (body?.supportTier !== undefined) {
    if (!Object.hasOwn(SUPPORT_TIER_INFO, body.supportTier)) return NextResponse.json({ error: "Choose a support tier." }, { status: 400 });
    patch.supportTier = body.supportTier;
  }
  if (body?.clientName !== undefined) patch.clientName = emptyToNull(body.clientName);
  if (body?.clientEmail !== undefined) {
    const email = emptyToNull(body.clientEmail);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "That client email isn't a valid address." }, { status: 400 });
    patch.clientEmail = email?.toLowerCase() ?? null;
  }
  if (body?.paymentLink !== undefined) {
    const link = cleanPaymentLink(body.paymentLink);
    if (link === false) return NextResponse.json({ error: "The payment link has to be a full address that starts with https://." }, { status: 400 });
    patch.paymentLink = link;
  }
  if (body?.monthlyPaymentLink !== undefined) {
    const link = cleanPaymentLink(body.monthlyPaymentLink);
    if (link === false) return NextResponse.json({ error: "The payment link for monthly payments has to be a full address that starts with https://." }, { status: 400 });
    patch.monthlyPaymentLink = link;
  }
  const status = body?.status;
  if (status !== undefined && !PROPOSAL_STATUSES.includes(status)) return NextResponse.json({ error: "Invalid status." }, { status: 400 });

  const admin = createAdminClient();
  try {
    const { data: current, error } = await admin.from("proposals").select("status").eq("id", id).maybeSingle();
    if (error) throw error;
    if (!current) return NextResponse.json({ error: "Proposal not found." }, { status: 404 });
    await updateProposal(admin, id, patch);
    // A status set by hand does everything the button or the private link would do.
    if (status !== undefined && status !== current.status) {
      if (status === "sent") await markProposalSent(admin, id, guard.userId);
      else if (status === "draft") await returnProposalToDraft(admin, id);
      else {
        if (status === "accepted") await recordProposalAcceptance(admin, id, null);
        else await recordProposalDecline(admin, id, null, true);
        await finishAnswer(admin, id, guard.userId);
      }
    }
    return NextResponse.json({ data: { id } });
  } catch (err) {
    if (err instanceof ProposalError) return NextResponse.json({ error: err.message }, { status: 400 });
    const message = err instanceof Error ? err.message : "Failed to update the proposal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const admin = createAdminClient();
  try {
    await deleteProposal(admin, id);
    return NextResponse.json({ data: { ok: true } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to delete the proposal.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
