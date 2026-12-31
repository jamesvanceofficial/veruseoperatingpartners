// Server-only. Where someone came from, in one word or two, kept on the conversation for the figures in Marketing.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid, type Lead } from "@/modules/automation/leads";

export const DIRECT = "Direct";
export const leadSourceName = async (_admin: SupabaseClient, lead: Pick<Lead, "first_source">): Promise<string> => lead.first_source ?? DIRECT;

export async function visitSource(admin: SupabaseClient, visitId: unknown): Promise<string> {
  if (!isUuid(visitId)) return DIRECT;
  const { data, error } = await admin.from("page_views").select("source").eq("visit_id", visitId).not("source", "is", null).order("viewed_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return (data?.source as string) || DIRECT;
}
