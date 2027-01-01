// Server-only. "Send to client" (Stage 59): emails one person the private link
// and marks the proposal sent. The reminders and the signed confirmation go to
// the same person, because the address is saved on the proposal.
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverEmail, normalizeEmail, queueEmail } from "@/modules/automation/email";
import { needsReview, type Lead } from "@/modules/automation/leads";
import { proposalReady } from "@/modules/automation/templates";
import { isDisqualified } from "@/modules/opportunities/moves";
import { advanceDeal } from "@/modules/opportunities/stageTransition";
import { proposalUrl } from "./afterAnswer";
import { ensureProposalLink, ProposalError, startWaiting } from "./data";
import type { Proposal } from "./types";

const DAY = 24 * 60 * 60_000;
const KIND = "proposal_sent";
export const isEmailAddress = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export type Recipient = { name: string; email: string };

/** Who the form starts with: whoever it last went to, else the company's primary contact, else the address on the proposal. Empty when there is none. */
export async function suggestedRecipient(supabase: SupabaseClient, p: Pick<Proposal, "org_id" | "status" | "client_name" | "client_email">): Promise<Recipient> {
  const onProposal = { name: p.client_name ?? "", email: p.client_email ?? "" };
  if (p.status === "sent" && p.client_email) return onProposal;
  const { data, error } = await supabase.from("contacts").select("full_name, email").eq("org_id", p.org_id).not("email", "is", null).order("is_primary", { ascending: false }).order("created_at", { ascending: true });
  if (error) throw error;
  const contact = (data ?? []).find((c) => String(c.email).trim());
  return contact ? { name: (contact.full_name as string | null) ?? "", email: normalizeEmail(contact.email as string) } : onProposal;
}

export type LastSend = { recipient: string; status: "sent" | "waiting" | "failed"; error: string | null };

/** How the email of the current sending went. Null when it was marked as sent by hand. */
export async function getLastSend(supabase: SupabaseClient, p: Pick<Proposal, "id" | "sent_at">): Promise<LastSend | null> {
  if (!p.sent_at) return null;
  const { data, error } = await supabase.from("automated_emails").select("recipient, status, error, attempts").eq("dedupe_key", keyOf(p.id, p.sent_at)).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return { recipient: data.recipient as string, status: data.status === "sent" ? "sent" : data.status === "stopped" || (data.attempts as number) >= 5 ? "failed" : "waiting", error: data.error as string | null };
}

/** One key per sending, in the reminders' shape, so the background job can check it still applies the same way. */
const keyOf = (id: string, sentAt: string) => `${KIND}:${id}:${Date.parse(sentAt)}`;

/**
 * Sends the proposal. `lastSentAt` is what the page showed when the button was
 * pressed: only the first of two clicks still matches it, so a double click
 * can't send twice, and a page that is out of date is told to reload.
 */
export async function sendProposal(admin: SupabaseClient, id: string, to: { name: string; email: string }, lastSentAt: string | null, staffId: string | null): Promise<LastSend> {
  const email = normalizeEmail(to.email);
  if (!email) throw new ProposalError("There is no contact email, so nothing was sent. Type the client's email address first.");
  if (!isEmailAddress(email)) throw new ProposalError("That email isn't a valid address, so nothing was sent.");

  const { data, error } = await admin.from("proposals").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new ProposalError("Proposal not found.");
  const before = data as Proposal;
  if (before.status !== "draft" && before.status !== "sent") throw new ProposalError("They have already answered this proposal. To send it again, set it back to Draft with Edit proposal first.");
  if (stampOf(before.sent_at) !== stampOf(lastSentAt)) throw new ProposalError("This proposal was already sent a moment ago. Reload the page to see it.");
  await refuseTurnedAway(admin, before.opportunity_id);

  const started = await startWaiting(admin, before, { client_name: to.name.trim() || null, client_email: email });
  if (!started) throw new ProposalError("This proposal was already sent a moment ago. Reload the page to see it.");
  let emailId: string | null;
  try {
    const token = await ensureProposalLink(admin, started);
    await advanceDeal(admin, started.opportunity_id, "proposal_sent", staffId);
    emailId = await queueEmail(admin, {
      key: keyOf(id, started.sent_at!),
      kind: KIND,
      orgId: started.org_id,
      opportunityId: started.opportunity_id,
      audience: "client",
      to: email,
      expiresAt: new Date(Date.now() + 3 * DAY),
      content: proposalReady({ name: to.name, company: started.company_name, url: proposalUrl({ share_token: token }) }),
    });
  } catch (err) {
    // Nothing went out, so the proposal must not say it did.
    const { status, sent_at, client_name, client_email, accepted_at, declined_at, decline_reason, signed_name, signed_title, answered_done_at } = before;
    await admin.from("proposals").update({ status, sent_at, client_name, client_email, accepted_at, declined_at, decline_reason, signed_name, signed_title, answered_done_at }).eq("id", id);
    throw err;
  }
  if (emailId) await deliverEmail(admin, emailId);
  return (await getLastSend(admin, started)) ?? { recipient: email, status: "waiting", error: null };
}

const stampOf = (at: string | null) => (at ? Date.parse(at) : 0);

/** No email goes to someone who was disqualified or still waits for review. */
async function refuseTurnedAway(admin: SupabaseClient, opportunityId: string | null): Promise<void> {
  if (!opportunityId) return;
  const [deal, leads] = await Promise.all([
    admin.from("opportunities").select("stage, lost_reason").eq("id", opportunityId).maybeSingle(),
    admin.from("leads").select("review_reason, reviewed_at").eq("opportunity_id", opportunityId),
  ]);
  if (deal.error) throw deal.error;
  if (leads.error) throw leads.error;
  if (deal.data && isDisqualified(deal.data as { stage: string; lost_reason: string | null })) throw new ProposalError("This business is marked as not a fit, so nothing was sent. Bring it back on its page first.");
  if ((leads.data ?? []).some((l) => needsReview(l as Pick<Lead, "review_reason" | "reviewed_at">))) throw new ProposalError("This lead still needs your review, so nothing was sent. Approve it on the business page first.");
}
