// Pure. Which reminder a sent, unanswered proposal is due (Stage 58).
import type { AutomationSettings } from "@/modules/automation/settings";
import type { Proposal } from "./types";

const DAY = 24 * 60 * 60_000;
export type ProposalStep = "proposal_reminder_1" | "proposal_reminder_2" | "staff_proposal_unsigned";

export const proposalLinkWorks = (p: Pick<Proposal, "share_token" | "share_token_revoked_at" | "share_token_expires_at">, now: number): boolean =>
  Boolean(p.share_token) && !p.share_token_revoked_at && (!p.share_token_expires_at || Date.parse(p.share_token_expires_at) > now);

/** Still waiting for an answer on a link nobody has revoked. */
export const isUnanswered = (p: Pick<Proposal, "status" | "sent_at" | "share_token_revoked_at">): boolean => p.status === "sent" && Boolean(p.sent_at) && !p.share_token_revoked_at;

/** A client reminder more than a day late is skipped, so switching them back on sends no backlog. The owner's own alert never goes stale. */
export function proposalStepsDue(
  p: Pick<Proposal, "status" | "sent_at" | "share_token" | "share_token_revoked_at" | "share_token_expires_at">,
  s: Pick<AutomationSettings, "proposal_reminders_enabled" | "proposal_first_days" | "proposal_second_days" | "proposal_alert_days">,
  now: number
): ProposalStep[] {
  if (!s.proposal_reminders_enabled || !isUnanswered(p)) return [];
  const since = now - Date.parse(p.sent_at!);
  const inWindow = (days: number) => since >= days * DAY && since < (days + 1) * DAY;
  const due: ProposalStep[] = [];
  if (proposalLinkWorks(p, now)) {
    if (inWindow(s.proposal_first_days)) due.push("proposal_reminder_1");
    if (inWindow(s.proposal_second_days)) due.push("proposal_reminder_2");
  }
  if (since >= s.proposal_alert_days * DAY) due.push("staff_proposal_unsigned");
  return due;
}
