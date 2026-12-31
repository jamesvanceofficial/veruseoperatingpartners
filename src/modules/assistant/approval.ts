// Server-only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { campaignStatus, readTwilio } from "./twilio";

/** Keeps the "registration approved" mark true to what Twilio says. */
export async function checkApproval(admin: SupabaseClient): Promise<string | null> {
  const account = await readTwilio(admin);
  if (!account) return null;
  const { approved, status } = await campaignStatus(account);
  const { error } = await admin.from("assistant_settings").update(approved ? { text_approved_at: new Date().toISOString() } : { text_approved_at: null, text_on: false }).eq("id", 1);
  if (error) throw error;
  return status;
}
