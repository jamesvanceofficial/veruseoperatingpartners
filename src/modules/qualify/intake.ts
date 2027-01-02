// Server-only. Stage 64: what happens to someone's details once they arrive,
// the same whether they come from the contact form, another system's webhook
// or an API key: is it someone we know, does staff have to look first, do
// they qualify, who is told.
import type { SupabaseClient } from "@supabase/supabase-js";
import { captureLead, queueInstantReply, type Lead } from "@/modules/automation/leads";
import { finishStart } from "@/modules/leadForm/starts";
import { submitContactInquiry, type ContactInquiryInput } from "@/modules/marketing/data";
import { notifyNewLead } from "@/modules/marketing/notify";
import { sortLead } from "@/modules/opportunities/disqualify";
import { STAGE_LABELS, type PipelineStage } from "@/modules/opportunities/labels";
import { queueReviewAlert } from "@/modules/opportunities/review";
import { optInQuietly, touchOf, type ProspectRef } from "@/modules/outreach/state";
import type { Consent } from "./consent";
import { leadFacts } from "./leadFacts";
import { adLineFor, attachForm, findRepeat, type Submission } from "./repeat";
import { isQualified, type Answers } from "./rules";

export type IntakeForm = Omit<ContactInquiryInput, "answers" | "source"> & { answers: Answers };
export type IntakeFrom = {
  origin: "contact_form" | "webhook" | "api" | "chat";
  /** This site's own address, for the link in the owner's alert. */
  siteOrigin: string;
  visitId?: unknown;
  page?: unknown;
  /** They came through an outreach email's private link. */
  ref?: ProspectRef | null;
  /** Shown as their source when it isn't a visit to the site. */
  firstSource?: string;
  /** Stage 76: an AI added them as a warm lead from this list, with its name as the campaign. */
  warm?: { listId: string; listName: string };
  /** Added with an API key: nobody gets an email, now or later. */
  quiet?: boolean;
  /** Stage 67: they ticked the agreement to texts and emails on this form. */
  consent?: Consent | null;
  timeZone?: unknown;
  /** Runs the owner's alert once the visitor has their answer. Left out: it is sent on the spot. */
  later?: (work: () => Promise<void>) => void;
};
export type IntakeResult = {
  /** Null only when the inquiry was saved but its lead record couldn't be. */
  lead: Lead | null;
  /** They already are a lead: the form was kept with it, and nothing on file was replaced. */
  submission: Submission | null;
  qualified: boolean | null;
  review: boolean;
  canBook: boolean;
  /** Queued, for the caller to deliver once it has answered. */
  emailId: string | null;
};

export async function takeLead(admin: SupabaseClient, form: IntakeForm, from: IntakeFrom): Promise<IntakeResult> {
  const { answers } = form;
  const later = from.later ?? ((work: () => Promise<void>) => work());
  const qualified = isQualified(answers.role);
  const repeat = await findRepeat(admin, { email: form.email, phone: form.phone, role: answers.role });

  if (repeat.decision === "attach") {
    const message = [form.biggestProblem && `Slowing them down: ${form.biggestProblem}`, form.whatTheyWantBuilt && `Wants built: ${form.whatTheyWantBuilt}`, form.revenueRange && `Revenue range: ${form.revenueRange}`, form.timeline && `Timeline: ${form.timeline}`].filter(Boolean).join("\n");
    const submission = await attachForm(admin, repeat.lead, { origin: from.origin, fullName: form.fullName, companyName: form.companyName, email: form.email, phone: form.phone, answers, hurts: form.biggestProblem, message, visitId: from.visitId, consent: from.consent, timeZone: from.timeZone });
    await finishStart(admin, form.startToken, repeat.lead);
    await optInQuietly(admin, from.ref ?? null, repeat.lead);
    const canBook = qualified !== false && repeat.state === "live";
    if (canBook && !from.quiet) await later(async () => notifyNewLead(form, `${from.siteOrigin}/organizations/${repeat.lead.org_id}`, await adLineFor(admin, repeat.lead), { stage: STAGE_LABELS[repeat.stage as PipelineStage] ?? null }));
    return { lead: repeat.lead, submission, qualified, review: false, canBook, emailId: null };
  }

  const { organizationId } = await submitContactInquiry(admin, { ...form, ...(from.ref ? { source: "outreach" } : from.origin === "contact_form" ? {} : { source: from.origin === "chat" ? "website chat" : from.origin }) });
  // Stage 50 — the lead record and the automatic reply. The inquiry is already saved, so a problem here never reaches the visitor.
  let lead: Lead | null = null;
  try {
    lead = await captureLead(admin, {
      orgId: organizationId,
      origin: from.origin,
      fullName: form.fullName,
      email: form.email,
      companyName: form.companyName,
      phone: form.phone,
      visitId: from.visitId,
      page: from.page,
      answers,
      reviewReason: repeat.reviewReason,
      quiet: from.quiet,
      consent: from.consent,
      timeZone: from.timeZone,
      touch: from.ref ? touchOf(from.ref) : from.firstSource ? { first_source: from.firstSource, ...(from.warm ? { utm_source: "list", utm_campaign: from.warm.listName } : {}) } : undefined,
      listId: from.warm?.listId ?? from.ref?.listId,
      warm: Boolean(from.warm),
    });
  } catch (err) {
    console.error("[automation] contact lead not captured:", err instanceof Error ? err.message : JSON.stringify(err));
  }
  await finishStart(admin, form.startToken, lead);
  await optInQuietly(admin, from.ref ?? null, lead);
  const review = repeat.decision === "review";
  // Not qualified: saved and sorted, with no alert and no email. Waiting for review: one alert, and nothing to them.
  if (!from.quiet && qualified !== false && !(review && lead)) await later(async () => notifyNewLead(form, `${from.siteOrigin}/organizations/${organizationId}`, await adLineFor(admin, lead)));
  let emailId: string | null = null;
  if (lead) {
    try {
      // In the chat the assistant is already answering them.
      emailId = from.quiet || qualified === false || (from.origin === "chat" && !review) ? null : review ? await queueReviewAlert(admin, lead, leadFacts(form, await adLineFor(admin, lead))) : await queueInstantReply(admin, lead);
      await sortLead(admin, lead);
    } catch (err) {
      console.error("[automation] contact lead not finished:", err instanceof Error ? err.message : JSON.stringify(err));
    }
  }
  return { lead, submission: null, qualified, review, canBook: qualified !== false && !review, emailId };
}
