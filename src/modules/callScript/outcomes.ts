// Server-only. One tap after a call (Stage 72): what came of it, and what follows from that.
import type { SupabaseClient } from "@supabase/supabase-js";
import { StaffError } from "@/modules/assistant/staff";
import { getLead } from "@/modules/assistant/store";
import { bookable, bookForLead } from "@/modules/automation/bookForLead";
import { handToPlan } from "@/modules/followups/runner";
import { disqualify, DisqualifyError } from "@/modules/opportunities/disqualify";
import { phoneKey } from "@/modules/qualify/rules";
import { formatDateTime } from "@/shared/format";
import { ownerZone } from "@/shared/ownerTime";
import { countTries, TRIES, type Outcome } from "./script";

const HOUR = 3_600_000;
const need = <T,>({ data, error }: { data: unknown; error: unknown }): T => {
  if (error) throw error;
  return data as T;
};
type Past = { id: string; outcome: Outcome | null; outcome_at: string | null };
const pastCalls = async (admin: SupabaseClient, orgId: string) => need<Past[]>(await admin.from("calls").select("id, outcome, outcome_at").eq("org_id", orgId).not("outcome", "is", null).order("outcome_at", { ascending: false }).order("id"));
export const getTries = async (admin: SupabaseClient, orgId: string) => countTries(await pastCalls(admin, orgId), ownerZone());

/** Puts it on the call COMPASS placed in the last 12 hours; a call from your own phone gets a row of its own. */
async function log(admin: SupabaseClient, b: { org_id: string; lead_id: string | null; phone: string | null }, userId: string, outcome: Outcome, callBackAt: string | null, now: Date): Promise<string> {
  const at = now.toISOString();
  const set = { outcome, outcome_at: at, call_back_at: callBackAt };
  const [last] = need<{ id: string; outcome: Outcome | null }[]>(await admin.from("calls").select("id, outcome").eq("org_id", b.org_id).gte("started_at", new Date(now.getTime() - 12 * HOUR).toISOString()).order("started_at", { ascending: false }).limit(1));
  if (last && !last.outcome) {
    need(await admin.from("calls").update(set).eq("id", last.id));
    return last.id;
  }
  const row = { org_id: b.org_id, lead_id: b.lead_id, direction: "out", phone: phoneKey(b.phone) ?? "not on file", status: outcome === "no_answer" ? "no_answer" : "completed", started_by: userId, started_at: at, ended_at: at, own_phone: true, ...set };
  return need<{ id: string }>(await admin.from("calls").insert(row).select("id").single()).id;
}

/** The same checks for a lead and for somebody on a list. */
export function readCallBack(body: Record<string, unknown>, now: Date): string {
  const at = typeof body.at === "string" ? Date.parse(body.at) : NaN;
  if (Number.isNaN(at) || at <= now.getTime()) throw new StaffError("Pick a day and time that is still to come.");
  if (at > now.getTime() + 90 * 24 * HOUR) throw new StaffError("Pick a day within the next 90 days.");
  return new Date(at).toISOString();
}
export function readReason(body: Record<string, unknown>): string {
  const reason = typeof body.reason === "string" ? body.reason.replace(/\s+/g, " ").trim().slice(0, 200) : "";
  if (!reason) throw new StaffError("Say in a few words why they aren't a fit.");
  return reason;
}

export type Recorded = { message: string; emails: string[] };
export async function recordOutcome(admin: SupabaseClient, orgId: string, userId: string, body: Record<string, unknown>, now = new Date()): Promise<Recorded> {
  const b = need<{ org_id: string; name: string; lead_id: string | null; phone: string | null; place: string } | null>(await admin.from("v_businesses").select("org_id, name, lead_id, phone, place").eq("org_id", orgId).maybeSingle());
  if (!b) throw new StaffError("That business is no longer there. Reload the page.");
  if (b.place !== "open" && b.place !== "started") throw new StaffError("They aren't an open lead any more. Reload the page.");
  const at = typeof body.at === "string" ? Date.parse(body.at) : NaN;

  if (body.outcome === "booked") {
    if (Number.isNaN(at)) throw new StaffError("Pick the time of the walkthrough.");
    const booked = await bookForLead(admin, await bookable(admin, b.lead_id), new Date(at).toISOString());
    await log(admin, b, userId, "booked", null, now);
    return { message: `Booked for ${formatDateTime(booked.startsAt)}. The invite is on its way.`, emails: booked.emails };
  }
  if (body.outcome === "call_back") {
    const when = readCallBack(body, now);
    await log(admin, b, userId, "call_back", when, now);
    return { message: `Saved. They will be under Do next on your Dashboard: ${formatDateTime(when)}.`, emails: [] };
  }
  if (body.outcome === "not_a_fit") {
    const reason = readReason(body);
    try {
      await disqualify(admin, { orgId }, reason, userId);
    } catch (err) {
      if (err instanceof DisqualifyError) throw new StaffError(err.message);
      throw err;
    }
    await log(admin, b, userId, "not_a_fit", null, now);
    return { message: "Marked as not a fit. Everything to them has stopped.", emails: [] };
  }
  if (body.outcome !== "no_answer") throw new StaffError("Choose what came of the call.");

  const id = await log(admin, b, userId, "no_answer", null, now);
  const { tries, days } = await getTries(admin, orgId);
  const said = `Logged. That is try ${tries}.`;
  if (tries < TRIES || days < TRIES) return { message: `${said} Leave the voicemail, then send the text.`, emails: [] };
  const lead = await getLead(admin, b.lead_id);
  const why = lead ? await handToPlan(admin, lead, now) : b.place === "started" ? "They didn't tick the agreement to hear from us" : "They didn't come in through a form";
  if (why) return { message: `${said} The follow-up plan can't take over. ${why.replace(/\.$/, "")}.`, emails: [] };
  need(await admin.from("calls").update({ handed_over: true }).eq("id", id));
  return { message: `${said} Three days without an answer, so the follow-up plan takes it from here.`, emails: [] };
}
