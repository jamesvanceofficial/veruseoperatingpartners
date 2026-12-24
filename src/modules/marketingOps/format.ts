import { formatNumber } from "@/shared/format";

/** Whole amounts from 100 up, cents below. A dash when there is nothing to divide. */
export function money(n: number | null, currency: string | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  const digits = Math.abs(n) >= 100 || Number.isInteger(n) ? 0 : 2;
  return new Intl.NumberFormat("en-US", { style: "currency", currency: currency ?? "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}
export const per = (amount: number, count: number): number | null => (count > 0 ? amount / count : null);
export function percent(n: number | null): string {
  if (n === null || !Number.isFinite(n)) return "—";
  const p = n * 100;
  return `${p > 0 && p < 10 ? p.toFixed(1) : Math.round(p)}%`;
}
export const plural = (n: number, word: string, many = `${word}s`) => `${formatNumber(n)} ${n === 1 ? word : many}`;
/** ACTIVE -> Active, ADSET_PAUSED -> Adset paused */
export const statusText = (s: string | null) => (s ? s.charAt(0) + s.slice(1).toLowerCase().replace(/_/g, " ").replace("adset", "ad set") : "—");
