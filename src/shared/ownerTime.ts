import { dateIn, isTimeZone } from "@/modules/automation/time";

/**
 * Stage 55 — every date and time in COMPASS shows in one time zone: the
 * booking time zone from Settings, whoever is looking and wherever the
 * server runs. It is one value for the whole business, so it lives on
 * globalThis: the server sets it (ownerTimeServer.ts) and <OwnerZone>
 * hands the same value to the browser before anything below it renders.
 */
export const DEFAULT_ZONE = "America/New_York";
const store = globalThis as unknown as { __verusOwnerZone?: string };

export const ownerZone = (): string => store.__verusOwnerZone ?? DEFAULT_ZONE;

/** The zone the way people say it: "Eastern", not "America/New_York". */
export function zoneName(zone: string = ownerZone()): string {
  const long = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longGeneric" }).formatToParts(new Date()).find((p) => p.type === "timeZoneName")?.value ?? zone;
  return long.replace(/ Time$/, "");
}

export function setOwnerZone(zone: unknown): void {
  if (isTimeZone(zone)) store.__verusOwnerZone = zone;
}

/** Today's date (YYYY-MM-DD) where the owner is. Never `new Date().toISOString().slice(0, 10)`: that is tomorrow from 7 or 8 PM Eastern. */
export const ownerToday = (now: Date = new Date()): string => dateIn(now, ownerZone());
