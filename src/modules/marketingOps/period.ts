// Pure. The period picker every Marketing screen shares.
import { dateIn } from "../automation/time";

export const PERIODS = [
  { key: "7", label: "7 days" },
  { key: "30", label: "30 days" },
  { key: "90", label: "90 days" },
  { key: "all", label: "All time" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

type Param = string | string[] | undefined;
export const oneParam = (v: Param): string | null => (typeof v === "string" && v ? v : null);

export function parsePeriod(value: Param): PeriodKey {
  return PERIODS.find((p) => p.key === value)?.key ?? "30";
}

export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** First and last calendar day of a period, today included. `from` is null for all time. */
export function rangeOf(period: PeriodKey, timeZone: string, now = new Date()): { from: string | null; to: string } {
  const to = dateIn(now, timeZone);
  return { from: period === "all" ? null : addDays(to, 1 - Number(period)), to };
}

/** "in the last 30 days" / "so far" for sentences. */
export const inPeriod = (p: PeriodKey) => (p === "all" ? "so far" : `in the last ${p} days`);
