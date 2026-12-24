import { Resend } from "resend";
import { renderEmail } from "@/modules/automation/templates";

/**
 * Support-ticket email notifications — same Resend infrastructure and env
 * vars (RESEND_API_KEY/LEAD_NOTIFICATION_FROM/LEAD_NOTIFICATION_TO) as
 * marketing/notify.ts's notifyNewLead(). Never blocks or fails the ticket
 * save: both functions log and swallow any error, exactly like the
 * existing lead-notification convention.
 */
export async function notifyNewSupportTicket(input: { orgName: string; subject: string; priority: string; description: string | null; ticketUrl: string }): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.LEAD_NOTIFICATION_FROM;
  const to = process.env.LEAD_NOTIFICATION_TO;
  if (!apiKey || !from || !to) return;

  const subject = `New support ticket: ${input.orgName} — ${input.subject}`;
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to,
      subject,
      ...renderEmail({
        subject,
        body: ["A new support ticket came in."],
        facts: [
          ["Company", input.orgName],
          ["Priority", input.priority],
          ["Subject", input.subject],
          ["Request", input.description || "No description"],
        ],
        button: { label: "Open the ticket", url: input.ticketUrl },
      }, null),
    });
    if (error) console.error("notifyNewSupportTicket: Resend rejected the send", error);
  } catch (err) {
    console.error("notifyNewSupportTicket: failed to send via Resend", err);
  }
}

export async function notifyClientOfReply(input: { clientEmail: string; orgName: string; subject: string; replyBody: string; ticketUrl: string }): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.LEAD_NOTIFICATION_FROM;
  if (!apiKey || !from || !input.clientEmail) return;

  const subject = `New reply on your support ticket: ${input.subject}`;
  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from,
      to: input.clientEmail,
      subject,
      ...renderEmail({
        subject,
        body: [`There's a new reply on your support ticket for ${input.orgName}.`, input.replyBody],
        button: { label: "Open the ticket", url: input.ticketUrl },
      }, null),
    });
    if (error) console.error("notifyClientOfReply: Resend rejected the send", error);
  } catch (err) {
    console.error("notifyClientOfReply: failed to send via Resend", err);
  }
}
