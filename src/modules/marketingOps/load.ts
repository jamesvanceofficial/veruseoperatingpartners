// Server-only. What every Marketing screen needs before it can draw anything.
import { createClient } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { getAutomationSettings } from "@/modules/automation/settings";
import { getSyncState } from "./data";
import { parsePeriod, rangeOf } from "./period";
import { getMarketingSettings } from "./settings";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** VERUS staff only: anyone else gets "not found". */
export const requireMarketing = requireStaffPage;

export async function loadMarketing(searchParams: SearchParams) {
  await requireMarketing();
  const params = await searchParams;
  const period = parsePeriod(params.days);
  const supabase = await createClient();
  const [automation, settings, sync] = await Promise.all([getAutomationSettings(supabase), getMarketingSettings(supabase), getSyncState(supabase)]);
  return { params, period, supabase, automation, settings, sync, timeZone: automation.booking_time_zone, range: rangeOf(period, automation.booking_time_zone) };
}
export type MarketingContext = Awaited<ReturnType<typeof loadMarketing>>;

export function logFailure(screen: string, err: unknown): void {
  console.error(`[marketing] ${screen} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
}
