// Pure. VERUS business days: Monday to Friday, federal holidays left out.
// Dates are YYYY-MM-DD.
import { isFederalHoliday } from "./holidays";

const nextDate = (date: string): string => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export function isBusinessDay(date: string): boolean {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return weekday !== 0 && weekday !== 6 && !isFederalHoliday(date);
}

/** The date `days` business days after this one; the day itself never counts. */
export function addBusinessDays(date: string, days: number): string {
  let d = date;
  for (let left = days; left > 0; ) {
    d = nextDate(d);
    if (isBusinessDay(d)) left--;
  }
  return d;
}
