"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * A date and time in the viewer's own time zone, zone named ("Dec 21, 2026,
 * 9:00 AM EST"). The server runs in UTC, so a server-formatted time is hours
 * off for everyone; until the browser takes over this says UTC.
 */
export function LocalTime({ value }: { value: string | null | undefined }) {
  const timeZone = useSyncExternalStore(
    subscribe,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    () => "UTC"
  );
  if (!value) return "—";
  return (
    <time dateTime={value}>
      {new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(value))}
    </time>
  );
}
