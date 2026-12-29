import { Resend } from "resend";
import { renderEmail } from "@/modules/automation/templates";
import { leadFacts } from "@/modules/qualify/leadFacts";
import { NO_ANSWERS } from "@/modules/qualify/rules";
import type { ContactInquiryInput } from "./data";

/**
 * Stage 18 requirement 6's "notify me" — email via Resend. Never blocks
 * or fails the form submission: the lead is already saved to the CRM by
 * the time this runs (that's the durable outcome), so a missing API key
 * or a Resend outage should never lose or error out a real lead. Degrades
 * silently (no email sent) if RESEND_API_KEY/LEAD_NOTIFICATION_FROM/
 * LEAD_NOTIFICATION_TO aren't set yet — same "app works without every
 * optional integration configured" convention as everywhere else.
 */
export async function notifyNewLead(input: ContactInquiryInput, orgUrl: string, ad: string, /** Stage 62: they already are a lead, so this form was kept with it. */ again?: { stage: string | null }): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.LEAD_NOTIFICATION_FROM;
  const to = process.env.LEAD_NOTIFICATION_TO;
  if (!apiKey || !from || !to) return;

  const subject = `${again ? "Existing lead wrote again" : "New website inquiry"}: ${input.companyName}`;
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to,
      subject,
      ...renderEmail({
        subject,
        body: [again ? `This person is already a lead, so the new form was added to it.${again.stage ? ` Their deal is at ${again.stage}.` : ""}` : "A new lead from a form on the VERUS website."],
        facts: [
          ...leadFacts({ ...input, answers: input.answers ?? NO_ANSWERS }, ad),
          ["Revenue range", input.revenueRange || "—"],
          ["Timeline", input.timeline || "—"],
          ["Biggest business problem", input.biggestProblem || "—"],
          ["What they want built", input.whatTheyWantBuilt || "—"],
        ],
        button: { label: "Open in COMPASS", url: orgUrl },
      }, null),
    });
    if (error) console.error("notifyNewLead: Resend rejected the send", error);
  } catch (err) {
    // Logged, not thrown — see the doc comment above.
    console.error("notifyNewLead: failed to send via Resend", err);
  }
}
