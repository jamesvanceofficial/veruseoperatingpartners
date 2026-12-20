// Pure: US federal holidays for any year, with the weekday they are observed on.

export type Holiday = { name: string; date: string; observed: string };

const key = (d: Date) => d.toISOString().slice(0, 10);
const day = (year: number, month: number, date: number) => new Date(Date.UTC(year, month - 1, date));

/** The nth (1 = first) given weekday of a month; 0 = Sunday. */
function nth(year: number, month: number, weekday: number, n: number): Date {
  const first = day(year, month, 1).getUTCDay();
  return day(year, month, 1 + ((weekday - first + 7) % 7) + (n - 1) * 7);
}

function last(year: number, month: number, weekday: number): Date {
  const end = day(year, month + 1, 0);
  return day(year, month, end.getUTCDate() - ((end.getUTCDay() - weekday + 7) % 7));
}

/** Saturday holidays are observed the Friday before, Sunday ones the Monday after. New Year's Day can be observed on December 31 of the year before. */
export function federalHolidays(year: number): Holiday[] {
  const list: [string, Date][] = [
    ["New Year's Day", day(year, 1, 1)],
    ["Martin Luther King Jr. Day", nth(year, 1, 1, 3)],
    ["Washington's Birthday", nth(year, 2, 1, 3)],
    ["Memorial Day", last(year, 5, 1)],
    ["Juneteenth", day(year, 6, 19)],
    ["Independence Day", day(year, 7, 4)],
    ["Labor Day", nth(year, 9, 1, 1)],
    ["Columbus Day", nth(year, 10, 1, 2)],
    ["Veterans Day", day(year, 11, 11)],
    ["Thanksgiving Day", nth(year, 11, 4, 4)],
    ["Christmas Day", day(year, 12, 25)],
  ];
  return list.map(([name, d]) => {
    const shift = d.getUTCDay() === 6 ? -1 : d.getUTCDay() === 0 ? 1 : 0;
    return { name, date: key(d), observed: key(new Date(d.getTime() + shift * 86_400_000)) };
  });
}

/** True for the holiday itself and for the weekday it is observed on. `date` is YYYY-MM-DD. */
export function isFederalHoliday(date: string): boolean {
  const year = Number(date.slice(0, 4));
  // Next year's list too: its New Year's Day may be observed on this December 31.
  return [year, year + 1].some((y) => federalHolidays(y).some((h) => h.date === date || h.observed === date));
}
