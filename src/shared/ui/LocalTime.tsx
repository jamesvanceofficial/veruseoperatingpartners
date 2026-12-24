"use client";

import { formatDateTime } from "@/shared/format";

/**
 * A date and time in the owner's time zone (Settings), written plainly:
 * "Today 2:01 AM", "Dec 22, 9:00 AM". The server and the browser format it
 * the same way; only the word "Today" can go stale around midnight, which is
 * what suppressHydrationWarning is for.
 */
export function LocalTime({ value }: { value: string | null | undefined }) {
  if (!value) return "—";
  return (
    <time dateTime={value} suppressHydrationWarning>
      {formatDateTime(value)}
    </time>
  );
}
