// Server-only. Calls through Twilio (Stage 70): the owner's phone rings first, then the lead's.
import type { SupabaseClient } from "@supabase/supabase-js";
import { StaffError } from "@/modules/assistant/staff";
import { readTwilio, startVoiceCall, type Fetch } from "@/modules/assistant/twilio";
import { TWILIO_HOOK } from "@/modules/assistant/texts";
import { captureLead, type Lead } from "@/modules/automation/leads";
import { submitContactInquiry } from "@/modules/marketing/data";
import { queueReviewAlert } from "@/modules/opportunities/review";
import { deliverEmail } from "@/modules/automation/email";
import type { Outcome } from "@/modules/callScript/script";
import { prospectName } from "@/modules/outreach/rules";
import { phoneKey } from "@/modules/qualify/rules";
import { askOwner, askToTake, connectLead, endStatus, noticeToLead, respond, ringOwner, showPhone, sorry, type CallOptions, type CallStatus, type Step } from "./twiml";

export type CallSettings = { my_phone: string | null; twilio_number: string | null; record_on: boolean; notice_on: boolean };
export type Call = {
  id: string; org_id: string | null; /** Stage 77: somebody on a list, and the list. */ prospect_id: string | null; list_id: string | null; lead_id: string | null; direction: "in" | "out"; phone: string; status: CallStatus; error: string | null; twilio_sid: string | null;
  recorded: boolean; recording_sid: string | null; recording_seconds: number | null;
  words_status: "off" | "waiting" | "done" | "failed"; words_problem: string | null; transcript: string | null;
  breakdown: string | null; breakdown_status: "none" | "waiting" | "done" | "failed"; breakdown_problem: string | null; notes: string | null;
  started_at: string; answered_at: string | null; ended_at: string | null; seconds: number | null;
  /** What came of it, pressed after the call (Stage 72). */
  own_phone: boolean; outcome: Outcome | null; outcome_at: string | null; call_back_at: string | null; handed_over: boolean;
};
/** What the screens get: everything but the transcript's raw lines. */
export const CALL_COLUMNS = "id, org_id, lead_id, direction, phone, status, error, recorded, recording_sid, recording_seconds, words_status, words_problem, transcript, breakdown, breakdown_status, breakdown_problem, notes, started_at, answered_at, ended_at, seconds, own_phone, outcome, outcome_at, call_back_at, handed_over";

const need = <T,>({ data, error }: { data: unknown; error: unknown }): T => {
  if (error) throw error;
  return data as T;
};
const change = async (admin: SupabaseClient, id: string, set: Partial<Call>): Promise<void> => void need(await admin.from("calls").update(set).eq("id", id));
export const getCall = async (admin: SupabaseClient, id: string): Promise<Call | null> => need<Call | null>(await admin.from("calls").select("*").eq("id", id).maybeSingle());

// ---------- settings ----------

export const getCallSettings = async (db: SupabaseClient): Promise<CallSettings> => need<CallSettings>(await db.from("call_settings").select("my_phone, twilio_number, record_on, notice_on").eq("id", 1).single());

export async function saveCallSettings(admin: SupabaseClient, body: Record<string, unknown>): Promise<void> {
  const number = (name: string, label: string): string | null => {
    const typed = typeof body[name] === "string" ? (body[name] as string).trim() : "";
    if (!typed) return null;
    const key = phoneKey(typed);
    if (!key) throw new StaffError(`${label} must be a US or Canadian number with ten digits.`);
    return `+1${key}`;
  };
  const set = { my_phone: number("my_phone", "Your phone number"), twilio_number: number("twilio_number", "The Twilio number"), record_on: body.record_on === true, notice_on: body.notice_on === true };
  if (set.my_phone && set.my_phone === set.twilio_number) throw new StaffError("Your own phone and the Twilio number can't be the same.");
  need(await admin.from("call_settings").update({ ...set, updated_at: new Date().toISOString() }).eq("id", 1));
}

/** Why no call can be made, or null. */
export async function callsNotReady(admin: SupabaseClient): Promise<string | null> {
  const [account, s] = await Promise.all([readTwilio(admin), getCallSettings(admin)]);
  if (!account) return "Calling is off until Twilio is connected.";
  return s.my_phone && s.twilio_number ? null : "Calling is off until your phone number and the Twilio number are saved.";
}

// ---------- calling a lead ----------

/** Who is called: a business, or somebody on a list. */
type Callee = { org_id: string | null; lead_id: string | null; prospect_id: string | null; list_id: string | null };

export async function startCall(admin: SupabaseClient, orgId: string, userId: string, send?: Fetch): Promise<Call> {
  const business = need<{ name: string; phone: string | null; lead_id: string | null } | null>(await admin.from("v_businesses").select("name, phone, lead_id").eq("org_id", orgId).maybeSingle());
  if (!business) throw new StaffError("That business is no longer there. Reload the page.");
  return dial(admin, { org_id: orgId, lead_id: business.lead_id, prospect_id: null, list_id: null }, business.phone, userId, send);
}

export async function dial(admin: SupabaseClient, who: Callee, phone: string | null, userId: string, send?: Fetch): Promise<Call> {
  const problem = await callsNotReady(admin);
  if (problem) throw new StaffError(problem);
  // The last ten digits of a foreign number would ring a stranger.
  const key = phone?.startsWith("+") && !phone.startsWith("+1") ? null : phoneKey(phone);
  if (!key) throw new StaffError("There is no US or Canadian phone number on file for them.");
  const open = need<unknown[]>(await admin.from("calls").select("id").in("status", ["starting", "ringing", "in_progress"]).eq("direction", "out").gte("started_at", new Date(Date.now() - 60_000).toISOString()).limit(1));
  if (open.length) throw new StaffError("A call is already being connected. Your phone should be ringing.");
  const s = await getCallSettings(admin);
  const account = (await readTwilio(admin))!;
  const call = need<Call>(await admin.from("calls").insert({ ...who, direction: "out", phone: key, started_by: userId, recorded: s.record_on, words_status: s.record_on ? "waiting" : "off" }).select("*").single());
  try {
    const sid = await startVoiceCall(account, { to: s.my_phone!, from: s.twilio_number!, url: stepUrl(call.id, "owner"), callback: stepUrl(call.id, "status") }, send);
    await admin.from("calls").update({ twilio_sid: sid }).eq("id", call.id);
    await admin.from("calls").update({ status: "ringing" }).eq("id", call.id).eq("status", "starting");
    return { ...call, status: "ringing", twilio_sid: sid };
  } catch (err) {
    const why = err instanceof Error ? err.message : "Twilio didn't answer";
    await change(admin, call.id, { status: "failed", error: why, ended_at: new Date().toISOString(), words_status: "off", recorded: false });
    throw new StaffError(`The call didn't start. Twilio says: ${why}`);
  }
}

// ---------- what Twilio tells us, and asks ----------

export const stepUrl = (callId: string, step: Step): string => `${TWILIO_HOOK}?call=${callId}&at=${step}`;
const optionsFor = (call: Pick<Call, "id" | "recorded">, s: CallSettings): CallOptions => ({ url: (step) => stepUrl(call.id, step), record: call.recorded, notice: s.notice_on });
type Params = Record<string, string>;

async function nameOf(admin: SupabaseClient, call: Call): Promise<string> {
  if (call.prospect_id && !call.org_id) {
    const p = need<Parameters<typeof prospectName>[0] | null>(await admin.from("outreach_prospects").select("first_name, last_name, email, company, phone").eq("id", call.prospect_id).maybeSingle());
    return p ? [[p.first_name, p.last_name].filter(Boolean).join(" "), p.company].filter(Boolean).join(", ") || prospectName(p) : "someone on a list";
  }
  const org = call.org_id ? need<{ name: string } | null>(await admin.from("organizations").select("name").eq("id", call.org_id).maybeSingle()) : null;
  return org?.name ?? "an unknown number";
}

/** One signed request about a call we know. Returns the TwiML to answer with. */
export async function callStep(admin: SupabaseClient, callId: string, step: string, p: Params): Promise<string> {
  const call = await getCall(admin, callId);
  if (!call) return respond("<Hangup/>");
  const now = new Date().toISOString();
  const s = await getCallSettings(admin);
  const o = optionsFor(call, s);
  const ended = Boolean(call.ended_at);
  if (step === "owner") return ended ? respond("<Hangup/>") : askOwner(o, await nameOf(admin, call));
  if (step === "connect") return ended || !s.twilio_number ? respond("<Hangup/>") : connectLead(o, `+1${call.phone}`, s.twilio_number);
  if (step === "answered" || step === "taken") {
    await change(admin, call.id, { status: "in_progress", answered_at: now });
    return step === "answered" ? noticeToLead(o) : respond();
  }
  if (step === "take") return askToTake(o, await nameOf(admin, call));
  if (step === "dialed") {
    // The owner's voicemail answers too, but never presses a key.
    const talked = Boolean(call.answered_at);
    const status = talked ? endStatus(p.DialCallStatus) : endStatus(p.DialCallStatus) === "completed" ? "no_answer" : endStatus(p.DialCallStatus);
    await finish(admin, call, status, talked ? Number(p.DialCallDuration) || 0 : null, status === "failed" ? "Twilio couldn't connect the call" : null);
    return call.direction === "in" && !talked ? sorry() : respond("<Hangup/>");
  }
  if (step === "status") {
    if (!ended) {
      const status = endStatus(p.CallStatus);
      if (call.direction === "out" && !call.answered_at) await finish(admin, call, status === "completed" ? "cancelled" : status, null, status === "completed" ? "You picked up but didn't press a key, or hung up first" : status === "failed" ? "Twilio couldn't reach your phone" : "You didn't pick up your phone");
      else await finish(admin, call, call.answered_at ? "completed" : "no_answer", call.answered_at ? Math.round((Date.now() - Date.parse(call.answered_at)) / 1000) : null, null);
    }
    return respond();
  }
  if (step === "recorded") {
    if (p.RecordingStatus === "completed" && /^RE[0-9a-f]{32}$/i.test(p.RecordingSid ?? "")) await change(admin, call.id, { recording_sid: p.RecordingSid, recording_seconds: Number(p.RecordingDuration) || null });
    return respond();
  }
  if (step === "words") await takeWords(admin, call, p, now);
  return respond();
}

async function finish(admin: SupabaseClient, call: Call, status: CallStatus, seconds: number | null, error: string | null): Promise<void> {
  const talked = status === "completed";
  need(await admin.from("calls").update({ status, seconds, error, ended_at: new Date().toISOString(), ...(talked ? {} : { recorded: false, words_status: "off" }) }).eq("id", call.id).is("ended_at", null));
}

async function takeWords(admin: SupabaseClient, call: Call, p: Params, now: string): Promise<void> {
  if (p.TranscriptionEvent === "transcription-error") return change(admin, call.id, { words_problem: (p.TranscriptionError || "Twilio couldn't write down the call").slice(0, 300) });
  if (p.TranscriptionEvent !== "transcription-content" || (p.Track !== "inbound_track" && p.Track !== "outbound_track")) return;
  let said = "";
  try {
    said = String((JSON.parse(p.TranscriptionData ?? "{}") as { transcript?: string }).transcript ?? "").trim();
  } catch {
    return;
  }
  if (!said) return;
  const at = Number.isNaN(Date.parse(p.Timestamp ?? "")) ? now : new Date(p.Timestamp).toISOString();
  const { error } = await admin.from("call_lines").upsert({ call_id: call.id, track: p.Track, sequence: Number(p.SequenceId) || 0, said_at: at, body: said.slice(0, 4000) }, { onConflict: "call_id,track,sequence", ignoreDuplicates: true });
  if (error) throw error;
}

/** Somebody phones the Twilio number. Answered at once; who they are is settled afterwards by nameCaller(). */
export async function incomingCall(admin: SupabaseClient, p: Params): Promise<{ twiml: string; callId: string | null }> {
  const s = await getCallSettings(admin);
  const key = phoneKey(p.From);
  const org = key ? need<string | null>(await admin.rpc("fn_org_by_phone", { p_key: key })) : null;
  const { data, error } = await admin.from("calls").insert({ org_id: org, direction: "in", phone: key ?? "withheld", status: "ringing", twilio_sid: p.CallSid, recorded: s.record_on && Boolean(s.my_phone), words_status: s.record_on && s.my_phone ? "waiting" : "off" }).select("*").single();
  // Twilio asks again when our first answer got lost.
  const call = error?.code === "23505" ? need<Call>(await admin.from("calls").select("*").eq("twilio_sid", p.CallSid).single()) : need<Call>({ data, error });
  if (!s.my_phone) {
    await finish(admin, call, "no_answer", null, "Your own phone number isn't saved, so nothing rang");
    return { twiml: sorry(), callId: call.id };
  }
  return { twiml: ringOwner(optionsFor(call, s), s.my_phone), callId: call.id };
}

/** Ties the call to a business: the one with that number, or a new lead that waits for review. */
export async function nameCaller(admin: SupabaseClient, callId: string): Promise<void> {
  const call = await getCall(admin, callId);
  if (!call) return;
  if (call.org_id) {
    const [lead] = need<{ id: string }[]>(await admin.from("leads").select("id").eq("org_id", call.org_id).order("created_at", { ascending: false }).limit(1));
    if (lead) await change(admin, call.id, { lead_id: lead.id });
    return;
  }
  const known = call.phone.length === 10;
  const name = known ? `Caller ${showPhone(call.phone)}` : "Caller, number withheld";
  const phone = known ? showPhone(call.phone) : "";
  const { organizationId } = await submitContactInquiry(admin, { companyName: name, fullName: "Unknown caller", email: "", phone, employeeCount: null, revenueRange: "", biggestProblem: "", whatTheyWantBuilt: "", timeline: "", source: "phone call" });
  await change(admin, call.id, { org_id: organizationId });
  const lead: Lead = await captureLead(admin, { orgId: organizationId, origin: "call", fullName: "Unknown caller", email: "", companyName: name, phone, visitId: null, page: null, reviewReason: "They phoned the Twilio number and we don't know them yet.", touch: { first_source: "Phone call" } });
  await change(admin, call.id, { lead_id: lead.id });
  const alert = await queueReviewAlert(admin, lead, [["Phone", phone || "Withheld"], ["Came from", "Phone call"]]);
  if (alert) await deliverEmail(admin, alert);
}

// ---------- staff ----------

export async function saveNotes(admin: SupabaseClient, id: string, notes: unknown): Promise<void> {
  if (typeof notes !== "string" || notes.length > 10_000) throw new StaffError("Those notes are too long.");
  if (!(await getCall(admin, id))) throw new StaffError("That call is no longer there. Reload the page.");
  await change(admin, id, { notes: notes.trim() || null });
}

export async function writeAgain(admin: SupabaseClient, id: string): Promise<void> {
  const call = await getCall(admin, id);
  if (!call?.transcript) throw new StaffError("There are no words to write a breakdown from.");
  await change(admin, id, { breakdown_status: "waiting", breakdown_problem: null });
}

export async function listCallsOf(db: SupabaseClient, orgId: string): Promise<Call[]> {
  return need<Call[]>(await db.from("calls").select(CALL_COLUMNS).eq("org_id", orgId).order("started_at", { ascending: false }).order("id"));
}
