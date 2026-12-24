// Pure. The Overview's day-by-day figures.
import { isLeadIn } from "./attribution";
import { addDays, daysBetween } from "./period";
import type { MarketingReport } from "./types";

export type TrendPoint = { from: string; to: string; spend: number; leads: number; booked: number };

/** Past this many days, one bar is a week. */
const MAX_BARS = 100;

export function trend(report: MarketingReport, range: { from: string | null; to: string }): TrendPoint[] {
  const days = [...report.spendByDay.map((d) => d.day), ...report.visitors.map((v) => v.day), ...report.people.flatMap((p) => Object.values(p.steps))].sort();
  const from = range.from ?? days[0] ?? range.to;
  const size = daysBetween(from, range.to) + 1 > MAX_BARS ? 7 : 1;
  const points: TrendPoint[] = [];
  for (let day = from; day <= range.to; day = addDays(day, size)) {
    const to = addDays(day, size - 1);
    points.push({ from: day, to: to < range.to ? to : range.to, spend: 0, leads: 0, booked: 0 });
  }
  const at = (day: string) => points[Math.floor(daysBetween(from, day) / size)];
  for (const d of report.spendByDay) if (at(d.day)) at(d.day).spend += Number(d.spend);
  for (const p of report.people) {
    if (isLeadIn(p, from, range.to)) at(p.leadDay!).leads++;
    if (p.steps.call_booked && at(p.steps.call_booked)) at(p.steps.call_booked).booked++;
  }
  return points;
}
