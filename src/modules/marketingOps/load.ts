// Server-only. What every Marketing screen needs before it can draw anything.
import { notFound } from "next/navigation";
import { createClient } from "@/shared/supabase/server";
import { getMyProfile, getSessionUser } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getAutomationSettings } from "@/modules/automation/settings";
import { getSyncState } from "./data";
import { parsePeriod, rangeOf } from "./period";
import { getMarketingSettings } from "./settings";

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** VERUS staff only: anyone else gets "not found". */
export async function requireMarketing(): Promise<void> {
  const user = await getSessionUser();
  const profile = user ? await getMyProfile(user.id) : null;
  if (profile?.status !== "ok" || !isVerusStaff(profile.profile.role)) notFound();
}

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
