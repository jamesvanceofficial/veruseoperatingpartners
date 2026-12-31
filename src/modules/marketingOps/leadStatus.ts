// Pure. Where a lead stands and what happens next on its own. Mirrors the
// rules in automation/job.ts and isStillWaiting() in automation/leads.ts:
// change them together.
import type { AutomationSettings } from "../automation/settings";
import { STAGE_LABELS, type PipelineStage } from "../opportunities/labels";
import { FOLLOW_UP_STAGES } from "../opportunities/moves";
import { FUNNEL_STEPS } from "./funnel";
import type { LeadBooking, MarketingLead, Step } from "./types";

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
type Sequences = Pick<AutomationSettings, "reminders_enabled" | "reminder_first_hours" | "reminder_second_hours" | "followup_enabled" | "followup_first_days" | "followup_second_days" | "followup_third_days">;

/** The furthest step they have reached; a no-show shows as one until they are held or rebooked. */
export function currentStep(lead: Pick<MarketingLead, "steps" | "bookings">): string {
  const order: Step[] = [...FUNNEL_STEPS.map((s) => s.step).filter((s) => s !== "client_won"), "proposal_accepted", "client_won"];
  const last = [...order].reverse().find((s) => lead.steps[s]);
  const label = last === "proposal_accepted" ? "Proposal accepted" : (FUNNEL_STEPS.find((s) => s.step === last)?.label ?? "Form submitted");
  if (last === "call_booked") {
    if (isNoShow(lead)) return "No-show";
    if (lead.bookings[0]?.status === "cancelled") return "Call cancelled";
  }
  return label;
}

export const upcomingCall = (lead: Pick<MarketingLead, "bookings">, now: number): LeadBooking | null =>
  lead.bookings.filter((b) => b.status === "booked" && Date.parse(b.startsAt) > now).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0] ?? null;

/** Their latest call that wasn't cancelled was marked a no-show. */
export const isNoShow = (lead: Pick<MarketingLead, "bookings">) => Boolean(lead.bookings.find((b) => b.status === "booked")?.missedAt);

export type FollowUp = { step: 1 | 2 | 3; at: number };

/** The next no-booking follow-up that will really go out, or null. */
export function nextFollowUp(lead: MarketingLead, s: Sequences, now: number): FollowUp | null {
  if (!s.followup_enabled || !lead.opportunityId || lead.quiet || lead.reviewReason || !FOLLOW_UP_STAGES.includes(lead.stage ?? "") || lead.hasNewer || lead.stopped || lead.bookings.length > 0) return null;
  const created = Date.parse(lead.requalifiedAt ?? lead.createdAt);
  for (const [i, days] of [s.followup_first_days, s.followup_second_days, s.followup_third_days].entries()) {
    const at = created + days * DAY;
    if (now >= at + DAY || lead.emails.some((e) => e.kind === `followup_${i + 1}`)) continue;
    return { step: (i + 1) as 1 | 2 | 3, at };
  }
  return null;
}

export type NextAction = { label: string; at: string | null };

export function nextAction(lead: MarketingLead, s: Sequences, now: number): NextAction {
  const iso = (t: number) => new Date(Math.max(t, now)).toISOString();
  const call = upcomingCall(lead, now);
  if (call) {
    const start = Date.parse(call.startsAt);
    // Someone who waits for review gets no reminders.
    if (s.reminders_enabled && !lead.reviewReason) {
      for (const [which, hours] of [["first", s.reminder_first_hours], ["second", s.reminder_second_hours]] as const) {
        const at = start - hours * HOUR;
        // Matches the job: no reminder for someone who picked the time after it was due.
        if (at > now && Date.parse(call.timeSetAt) <= at) return { label: `${which === "first" ? "First" : "Second"} call reminder`, at: iso(at) };
      }
    }
    return { label: "Asks you if the call happened", at: iso(Date.parse(call.endsAt) + 15 * 60_000) };
  }
  const waiting = lead.emails.find((e) => e.audience === "visitor" && e.status === "queued" && e.notBefore && Date.parse(e.notBefore) > now);
  if (waiting) return { label: "Missed-call email", at: waiting.notBefore };
  const last = lead.bookings.find((b) => b.status === "booked");
  if (last && !last.heldAt && !last.missedAt) {
    const ends = Date.parse(last.endsAt);
    if (now < ends + 15 * 60_000) return { label: "Asks you if the call happened", at: iso(ends + 15 * 60_000) };
    if (now < ends + DAY) return { label: "Counts the call as held if you don't answer", at: iso(ends + DAY) };
  }
  const follow = nextFollowUp(lead, s, now);
  if (follow) return { label: `Follow-up email ${follow.step} of 3`, at: iso(follow.at) };
  return { label: `None. ${whyNothing(lead, s)}`, at: null };
}

function whyNothing(lead: MarketingLead, s: Sequences): string {
  if (lead.steps.client_won) return "They're a client.";
  if (lead.disqualified) return "They are disqualified.";
  if (lead.reviewReason) return "They need your review.";
  if (lead.stage && !FOLLOW_UP_STAGES.includes(lead.stage)) return `Their deal is at ${STAGE_LABELS[lead.stage as PipelineStage] ?? "a later stage"}.`;
  if (lead.quiet) return "They were added with an API key, so nothing is sent on its own.";
  if (lead.hasNewer) return "They sent a newer form.";
  if (lead.stopped) return "They asked for no more follow-up email.";
  if (lead.bookings.length) return "They have booked before.";
  if (!s.followup_enabled) return "Follow-up is off in Settings.";
  if (!lead.opportunityId) return "They have no deal in the pipeline.";
  return "All follow-ups are done.";
}

/** The revenue range picked on a form, which the forms keep in the company's notes. */
export function revenueRange(orgNotes: string | null): string | null {
  return orgNotes?.match(/Revenue range \(self-reported[^)]*\): (.+)/)?.[1].trim() ?? null;
}

export const LEAD_FILTERS = [
  { key: "", label: "All leads" },
  { key: "not-booked", label: "Finished, not booked" },
  { key: "booked", label: "Booked" },
  { key: "no-show", label: "No-show" },
  { key: "qualified", label: "Qualified" },
  { key: "disqualified", label: "Disqualified" },
  { key: "review", label: "Needs review" },
] as const;

export function passesFilter(lead: MarketingLead, filter: string): boolean {
  if (filter === "not-booked") return Boolean(lead.assessment) && !lead.bookings.some((b) => b.status === "booked");
  if (filter === "booked") return lead.bookings.some((b) => b.status === "booked") && !isNoShow(lead);
  if (filter === "no-show") return isNoShow(lead);
  if (filter === "qualified") return !lead.disqualified && !lead.reviewReason;
  if (filter === "review") return Boolean(lead.reviewReason);
  if (filter === "disqualified") return lead.disqualified;
  return true;
}
