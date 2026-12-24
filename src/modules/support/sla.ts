import type { SupportTier } from "@/modules/assessments/buildTiers";
import { addBusinessDays, isBusinessDay } from "@/modules/automation/businessDays";
import { dateIn, zonedToUtc } from "@/modules/automation/time";
import { DEFAULT_ZONE } from "@/shared/ownerTime";

/** Support is measured in VERUS's own business hours: 9 AM to 5 PM Eastern, Monday to Friday, never on a federal holiday. */
const ZONE = DEFAULT_ZONE;
const OPENS = 9;
const CLOSES = 17;
const HOUR = 60 * 60_000;

const at = (date: string, hour: number): Date => {
  const [y, m, d] = date.split("-").map(Number);
  return zonedToUtc(y, m, d, hour, 0, ZONE)!;
};

/** Adds business time, carrying what is left of it into the next business day. */
function addBusinessHours(from: Date, hours: number): Date {
  let date = dateIn(from, ZONE);
  let left = hours * HOUR;
  for (;;) {
    if (isBusinessDay(date)) {
      const start = Math.max(from.getTime(), at(date, OPENS).getTime());
      const room = at(date, CLOSES).getTime() - start;
      if (room >= left) return new Date(start + left);
      if (room > 0) left -= room;
    }
    date = addBusinessDays(date, 1);
  }
}

/**
 * A ticket's response-due timestamp, computed once at creation from the
 * company's support tier. Must match each tier's `responseTime` in
 * buildTiers.ts:
 *   base: "2 business days", growth: "Next business day",
 *   pro: "Same business day" (the next one when it arrives after 5 PM or on
 *   a day off), enterprise: "Same day, with a dedicated contact" (4 business
 *   hours), custom: "Defined per engagement" (null: no fixed promise).
 */
export function computeResponseDueDate(tier: SupportTier | null, createdAt: Date): Date | null {
  const today = dateIn(createdAt, ZONE);
  switch (tier) {
    case "base":
      return at(addBusinessDays(today, 2), CLOSES);
    case "growth":
      return at(addBusinessDays(today, 1), CLOSES);
    case "pro":
      return isBusinessDay(today) && createdAt < at(today, CLOSES) ? at(today, CLOSES) : at(addBusinessDays(today, 1), CLOSES);
    case "enterprise":
      return addBusinessHours(createdAt, 4);
    default:
      return null;
  }
}

/** When a ticket counts as resolved: closing a resolved one keeps the day it was resolved; reopening clears it. */
export function resolvedAtFor(status: string, current: string | null, now: Date): string | null {
  return status === "resolved" || status === "closed" ? (current ?? now.toISOString()) : null;
}

export type SlaState = { kind: "no_sla" } | { kind: "met" } | { kind: "overdue"; overdueBy: string } | { kind: "due_soon"; dueIn: string } | { kind: "on_track"; dueIn: string };

function formatDuration(ms: number): string {
  const totalMinutes = Math.round(Math.abs(ms) / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

/**
 * The ticket-list/detail display state for a response deadline. `now` is
 * a parameter (never `new Date()` called internally) so this stays a
 * pure, testable function — the caller stamps the current time once.
 */
export function getSlaState(responseDueAt: string | null, firstRespondedAt: string | null, now: Date): SlaState {
  if (!responseDueAt) return { kind: "no_sla" };
  if (firstRespondedAt) return { kind: "met" };

  const due = new Date(responseDueAt);
  const diffMs = due.getTime() - now.getTime();

  if (diffMs < 0) return { kind: "overdue", overdueBy: formatDuration(diffMs) };
  if (diffMs < 1000 * 60 * 60 * 4) return { kind: "due_soon", dueIn: formatDuration(diffMs) };
  return { kind: "on_track", dueIn: formatDuration(diffMs) };
}
