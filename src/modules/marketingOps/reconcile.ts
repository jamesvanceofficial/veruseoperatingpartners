import type { SupabaseClient } from "@supabase/supabase-js";

/** Writes any funnel step our own records show and the event log doesn't have yet. Never throws: tracking must not break a form. */
export async function reconcileFunnel(admin: SupabaseClient): Promise<void> {
  const { error } = await admin.rpc("fn_funnel_reconcile");
  if (error) console.error("[marketing] funnel steps not saved:", error.message);
}
