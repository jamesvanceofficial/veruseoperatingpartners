// Server-only.
import { createAdminClient } from "@/shared/supabase/admin";
import { ownerZone, setOwnerZone } from "./ownerTime";

let loadedAt = 0;

/** The time zone from Settings, re-read at most once a minute. Falls back to the last known one (Eastern to start with). */
export async function loadOwnerZone(): Promise<string> {
  if (Date.now() - loadedAt < 60_000) return ownerZone();
  try {
    const { data } = await createAdminClient().from("automation_settings").select("booking_time_zone").limit(1).maybeSingle();
    setOwnerZone(data?.booking_time_zone);
    loadedAt = Date.now();
  } catch {
    // Settings not reachable: keep the last known zone.
  }
  return ownerZone();
}
