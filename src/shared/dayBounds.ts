import { zonedToUtc } from "@/modules/automation/time";
import { addDays } from "@/modules/marketingOps/period";

/** First and last instant of a calendar day in a time zone. */
export function dayBounds(day: string, timeZone: string): { from: string; to: string } {
  const start = (d: string) => {
    const [y, m, n] = d.split("-").map(Number);
    // Midnight doesn't exist on the day clocks change in a few zones; one o'clock does.
    return (zonedToUtc(y, m, n, 0, 0, timeZone) ?? zonedToUtc(y, m, n, 1, 0, timeZone))!.toISOString();
  };
  return { from: start(day), to: start(addDays(day, 1)) };
}
