import { zonedParts, zonedToUtc, dateIn } from "@/modules/automation/time";
import { ownerToday, ownerZone } from "./ownerTime";

export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(Number(amount))) return "—";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(Number(amount));
}

/** An exact amount: "$5,625", or "$5,625.50" when there are cents. For what someone owes, where rounding would be wrong. */
export function formatMoney(amount: number): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: Number.isInteger(amount) ? 0 : 2 }).format(amount);
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return "—";
  return new Intl.NumberFormat("en-US").format(Number(value));
}

const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** The calendar day a value stands for: a plain date is that date everywhere, an instant is its day in the owner's time zone. */
function dayOf(value: string): string | null {
  if (DAY_ONLY.test(value)) return value;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : dateIn(at, ownerZone());
}

function writeDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...options }).format(new Date(`${day}T00:00:00Z`));
}

/** "Dec 22", with the year only when it isn't this one: "Jan 5, 2027". */
export function formatDate(value: string | null | undefined, now: Date = new Date()): string {
  const day = value ? dayOf(value) : null;
  if (!day) return "—";
  const sameYear = day.slice(0, 4) === ownerToday(now).slice(0, 4);
  return writeDay(day, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

/** "December 22, 2026" — for documents a client keeps, where the year always belongs. */
export function formatLongDate(value: string | null | undefined): string {
  const day = value ? dayOf(value) : null;
  return day ? writeDay(day, { year: "numeric", month: "long", day: "numeric" }) : "—";
}

/** "2:01 AM" in the owner's time zone. */
export function formatTime(value: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: ownerZone(), hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

/** "Today 2:01 AM", "Yesterday 4:10 PM", "Tomorrow 9:00 AM", "Dec 22, 2:01 AM" — always in the owner's time zone. */
export function formatDateTime(value: string | null | undefined, now: Date = new Date()): string {
  const day = value ? dayOf(value) : null;
  if (!value || !day) return "—";
  if (DAY_ONLY.test(value)) return formatDate(value, now);
  const away = Math.round((Date.parse(day) - Date.parse(ownerToday(now))) / 86_400_000);
  const near = away === 0 ? "Today" : away === -1 ? "Yesterday" : away === 1 ? "Tomorrow" : null;
  return near ? `${near} ${formatTime(value)}` : `${formatDate(value, now)}, ${formatTime(value)}`;
}

/** For a datetime-local input: "YYYY-MM-DDTHH:mm" in the owner's time zone. fromDatetimeLocalValue() is the way back. */
export function toDatetimeLocalValue(value: string | null | undefined): string {
  if (!value) return "";
  const p = zonedParts(new Date(value), ownerZone());
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** The instant (ISO) typed into a datetime-local input, read as the owner's time zone. Empty when blank or not a real time. */
export function fromDatetimeLocalValue(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!m) return "";
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  return zonedToUtc(y, mo, d, h, mi, ownerZone())?.toISOString() ?? "";
}

/** Normalizes a form field to null when blank — every optional text column is stored as null, never "". */
export function emptyToNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function numberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}
