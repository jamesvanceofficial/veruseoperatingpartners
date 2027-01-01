// Server-only. What became of the outreach emails already sent (Stage 66).
// Asked for one email at a time, because the Resend plan has no webhook left
// for us. Runs before each send, so a campaign that must pause does so first.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutreachProvider } from "./provider";
import { handleEvents } from "./state";

// limit: a few on purpose, every two minutes, the longest-waiting first, so each one gets its turn and Resend isn't flooded.
const AT_ONCE = 5;
const AGAIN_AFTER_MS = 10 * 60_000;
/** A spam report can come weeks later. */
const WATCHED_MS = 30 * 86_400_000;

/** Looks up a few emails, the ones not asked about for longest first. Returns how many. */
export async function checkReports(admin: SupabaseClient, provider: OutreachProvider | null, now = new Date()): Promise<number> {
  if (!provider) return 0;
  const { data, error } = await admin.from("outreach_messages").select("id, provider_id, checked_at").eq("status", "sent").not("provider_id", "is", null).is("bounced_at", null).is("complained_at", null).gte("sent_at", new Date(now.getTime() - WATCHED_MS).toISOString()).order("checked_at", { ascending: true, nullsFirst: true }).limit(AT_ONCE);
  if (error) throw error;
  const due = (data ?? []).filter((m) => !m.checked_at || now.getTime() - Date.parse(m.checked_at as string) >= AGAIN_AFTER_MS);
  for (const m of due) {
    // Marked first, so one that can't be looked up doesn't hold up the others.
    const { error: markError } = await admin.from("outreach_messages").update({ checked_at: now.toISOString() }).eq("id", m.id);
    if (markError) throw markError;
    try {
      const event = await provider.lookUp(m.provider_id as string);
      if (event) await handleEvents(admin, [event]);
    } catch (err) {
      console.error(`[outreach] email ${m.id} not looked up:`, err instanceof Error ? err.message : JSON.stringify(err));
    }
  }
  return due.length;
}
