// Server-only. "What has happened" on a business page: v_timeline, oldest first, a page at a time.
import type { SupabaseClient } from "@supabase/supabase-js";
import { STAGE_LABELS, type PipelineStage } from "@/modules/opportunities/labels";
import { stepLabel } from "@/modules/opportunities/path";
import { readPage, type Paged } from "@/shared/paging";

export type Event = {
  id: string; at: string; kind: "call" | "text" | "email" | "chat" | "note" | "form" | "assessment" | "booking" | "proposal" | "payment" | "move" | "build" | "support";
  title: string | null; body: string | null; who: string | null; call_id: string | null; about: string | null; status: string | null; error: string | null;
};

/** `admin`: the view can only be read by the server. Money received shows to the owner alone. */
export const listEvents = (admin: SupabaseClient, orgId: string, owner: boolean, page: number): Promise<Paged<Event>> =>
  readPage<Event>(() => {
    const q = admin.from("v_timeline").select("id, at, kind, title, body, who, call_id, about, status, error", { count: "exact" }).eq("org_id", orgId);
    return (owner ? q : q.eq("owner_only", false)).order("at").order("id");
  }, page);

/** A stage move is stored as "from step:to step:from stage:to stage". */
export function moveWords(title: string): string {
  const [from, to, fromStage, toStage] = title.split(":");
  if (toStage === "lost") return "Moved to Lost";
  if (toStage === "nurture") return "Parked for later";
  if (from === to) return fromStage && fromStage !== toStage ? `${STAGE_LABELS[toStage as PipelineStage] ?? toStage}` : `On step ${to}: ${stepLabel(Number(to))}`;
  return `${Number(from) > Number(to) ? "Moved back" : "Moved"} to step ${to}: ${stepLabel(Number(to))}`;
}
