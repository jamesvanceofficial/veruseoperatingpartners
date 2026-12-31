// Server-only. Numbers that asked for no more texts, kept as their last ten digits.
import type { SupabaseClient } from "@supabase/supabase-js";

export async function textsStopped(admin: SupabaseClient, phoneKey: string): Promise<boolean> {
  const { data, error } = await admin.from("text_stops").select("phone_key").eq("phone_key", phoneKey).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

/** For good, for every lead with this number. Whatever was still waiting to go out is dropped. */
export async function stopTexts(admin: SupabaseClient, phoneKey: string): Promise<void> {
  const { error } = await admin.from("text_stops").upsert({ phone_key: phoneKey }, { onConflict: "phone_key", ignoreDuplicates: true });
  if (error) throw error;
  const { data: leads, error: leadError } = await admin.from("leads").select("id").eq("phone_key", phoneKey);
  if (leadError) throw leadError;
  const ids = (leads ?? []).map((l) => l.id as string);
  if (!ids.length) return;
  const { data: open, error: openError } = await admin.from("assistant_conversations").update({ status: "stopped", status_reason: "They asked us to stop texting" }).eq("channel", "text").in("lead_id", ids).select("id");
  if (openError) throw openError;
  if (!open?.length) return;
  const { error: dropError } = await admin.from("assistant_messages").update({ status: "failed", error: "Not sent: they asked for no more texts" }).in("conversation_id", open.map((o) => o.id as string)).eq("status", "queued");
  if (dropError) throw dropError;
}

/** Only START, sent by the number itself, lifts it. */
export async function startTexts(admin: SupabaseClient, phoneKey: string): Promise<void> {
  const { error } = await admin.from("text_stops").delete().eq("phone_key", phoneKey);
  if (error) throw error;
}
