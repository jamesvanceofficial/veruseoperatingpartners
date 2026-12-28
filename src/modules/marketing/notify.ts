import { Resend } from "resend";
import { renderEmail } from "@/modules/automation/templates";
import { roleLabel, teamSizeLabel } from "@/modules/qualify/rules";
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
export async function notifyNewLead(input: ContactInquiryInput, orgUrl: string): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.LEAD_NOTIFICATION_FROM;
  const to = process.env.LEAD_NOTIFICATION_TO;
  if (!apiKey || !from || !to) return;

  const subject = `New website inquiry: ${input.companyName}`;
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to,
      subject,
      ...renderEmail({
        subject,
        body: ["A new lead from the VERUS website contact form."],
        facts: [
          ["Role", roleLabel(input.answers?.role) ?? "Not asked on this form"],
          ["Team size", teamSizeLabel(input.answers?.teamSize) ?? "—"],
          ["Name", input.fullName],
          ["Email", input.email],
          ["Phone", input.phone || "—"],
          ["Company", input.companyName],
          ["Website", input.website || "—"],
          ["Industry", input.industry || "—"],
          ["Revenue range", input.revenueRange || "—"],
          ["Employee count", String(input.employeeCount ?? "—")],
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
