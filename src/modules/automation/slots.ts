// Pure functions: which call times are open. No DB access.
import type { DayOff } from "./daysOff";
import { isFederalHoliday } from "./holidays";
import { BOOKING_WINDOW_DAYS, CALL_MINUTES, type AutomationSettings } from "./settings";
import { minutesOf, zonedParts, zonedToUtc } from "./time";

export type Busy = { start: number; end: number };

const MINUTE = 60_000;

/**
 * Every open start time from now to 14 days out, oldest first. Start times
 * sit on the half hour counted from the day's opening time; one is open when
 * it respects the minimum notice and keeps the gap clear on both sides of
 * everything already in the calendar. Federal holidays (when blocked) and
 * days off are skipped whole, by their date in the booking time zone.
 */
export function openSlots(settings: AutomationSettings, busy: Busy[], now: Date, daysOff: Pick<DayOff, "starts_on" | "ends_on">[] = []): string[] {
  const tz = settings.booking_time_zone;
  const gap = settings.booking_gap_minutes * MINUTE;
  const earliest = now.getTime() + settings.booking_notice_hours * 60 * MINUTE;
  const latest = now.getTime() + BOOKING_WINDOW_DAYS * 24 * 60 * MINUTE;
  const first = minutesOf(settings.booking_start);
  const last = minutesOf(settings.booking_end) - CALL_MINUTES;
  const today = zonedParts(now, tz);

  const slots: string[] = [];
  for (let offset = 0; offset <= BOOKING_WINDOW_DAYS; offset++) {
    // Plain calendar arithmetic, so a day with 23 or 25 hours still counts as one day.
    const date = new Date(Date.UTC(today.year, today.month - 1, today.day + offset));
    if (!settings.booking_days.includes(date.getUTCDay())) continue;
    const name = date.toISOString().slice(0, 10);
    if (settings.block_federal_holidays && isFederalHoliday(name)) continue;
    if (daysOff.some((d) => d.starts_on <= name && name <= d.ends_on)) continue;
    for (let m = first; m <= last; m += CALL_MINUTES) {
      const at = zonedToUtc(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), Math.floor(m / 60), m % 60, tz);
      if (!at) continue;
      const start = at.getTime();
      const end = start + CALL_MINUTES * MINUTE;
      if (start < earliest || start > latest) continue;
      if (busy.some((b) => start < b.end + gap && end + gap > b.start)) continue;
      slots.push(at.toISOString());
    }
  }
  return slots;
}
