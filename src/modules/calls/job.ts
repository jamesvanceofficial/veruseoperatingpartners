// Server-only. What happens after a call: its words put together, and the breakdown written.
import type { SupabaseClient } from "@supabase/supabase-js";
import { WriteError, writeCallFields, writeCallNotes, type Deps } from "@/modules/assistant/brain";
import type { Call } from "./calls";
import { joinLines, type Line } from "./twiml";

const MINUTE = 60_000;
const rows = <T,>({ data, error }: { data: unknown; error: unknown }): T[] => {
  if (error) throw error;
  return (data as T[] | null) ?? [];
};

export async function finishCalls(admin: SupabaseClient, deps: Deps, now = Date.now()): Promise<void> {
  const ago = (minutes: number) => new Date(now - minutes * MINUTE).toISOString();
  // Twilio never said how these ended.
  rows(await admin.from("calls").update({ status: "failed", error: "Twilio never said how this call ended", ended_at: new Date(now).toISOString(), words_status: "off" }).in("status", ["starting", "ringing", "in_progress"]).lt("started_at", ago(5 * 60)));
  for (const call of rows<Call>(await admin.from("calls").select("*").eq("words_status", "waiting").lt("ended_at", ago(1)).order("ended_at"))) {
    const lines = rows<Line>(await admin.from("call_lines").select("track, sequence, said_at, body").eq("call_id", call.id).order("said_at"));
    if (lines.length) rows(await admin.from("calls").update({ transcript: joinLines(lines, call.direction, "Them"), words_status: "done", breakdown_status: "waiting" }).eq("id", call.id));
    // The last words can be slow to arrive.
    else if (Date.parse(call.ended_at!) < now - 5 * MINUTE) rows(await admin.from("calls").update({ words_status: "failed", words_problem: call.words_problem ?? "Twilio sent no words for this call. Transcription may not be switched on for the account" }).eq("id", call.id));
  }
  for (const call of rows<Call & { organization: { name: string } | null }>(await admin.from("calls").select("*, organization:organizations(name)").eq("breakdown_status", "waiting").order("ended_at"))) {
    const done = (set: Partial<Call>) => admin.from("calls").update(set).eq("id", call.id).eq("breakdown_status", "waiting");
    try {
      rows(await done({ breakdown: await writeCallNotes(admin, deps, { business: call.organization?.name ?? "someone", transcript: call.transcript ?? "" }), breakdown_status: "done", breakdown_problem: null }));
      await suggestFields(admin, deps, call);
    } catch (err) {
      if (!(err instanceof WriteError)) throw err;
      // No key is for the owner to fix; anything else is tried again for an hour.
      const over = !deps.ask || Date.parse(call.ended_at ?? call.started_at) < now - 60 * MINUTE;
      rows(await done({ breakdown_problem: err.message, ...(over ? { breakdown_status: "failed" } : {}) }));
    }
  }
}

/** Fills the blanks of the call script from what was said, for a person to confirm. The notes stand without it. */
async function suggestFields(admin: SupabaseClient, deps: Deps, call: Call & { organization: { name: string } | null }): Promise<void> {
  if ((!call.org_id && !call.prospect_id) || !call.transcript) return;
  try {
    const heard = await writeCallFields(admin, deps, { business: call.organization?.name ?? "someone", transcript: call.transcript });
    if (!Object.values(heard).some(Boolean)) return;
    if (!call.org_id) {
      const [p] = rows<{ call_notes: Record<string, unknown> | null }>(await admin.from("outreach_prospects").select("call_notes").eq("id", call.prospect_id!));
      rows(await admin.from("outreach_prospects").update({ call_notes: { ...(p?.call_notes ?? {}), heard: { ...heard, at: call.started_at } } }).eq("id", call.prospect_id!));
    } else rows(await admin.from("call_sheets").upsert({ org_id: call.org_id, heard: { ...heard, call_id: call.id, at: call.started_at } }, { onConflict: "org_id" }));
  } catch (err) {
    if (!(err instanceof WriteError)) throw err;
    console.error("[calls] script fields not filled:", err.message);
  }
}
