// Server-only. The list of who created, changed, tested or switched off what.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage, type Paged } from "@/shared/paging";

export type Actor = { id: string | null; label: string };
export type AuditRow = { id: number; at: string; actor_label: string; action: string; target: string; detail: string | null };

/** Never fails the change it describes. Never given a secret. */
export async function audit(admin: SupabaseClient, actor: Actor, action: string, target: string, detail?: string | null): Promise<void> {
  const { error } = await admin.from("integration_audit").insert({ actor: actor.id, actor_label: actor.label, action, target: target.slice(0, 200), detail: detail?.slice(0, 500) ?? null });
  if (error) console.error("[integrations] audit entry not saved:", error.message);
}

export const listAudit = (admin: SupabaseClient, page: number): Promise<Paged<AuditRow>> =>
  readPage<AuditRow>(() => admin.from("integration_audit").select("id, at, actor_label, action, target, detail", { count: "exact" }).order("at", { ascending: false }).order("id"), page);
