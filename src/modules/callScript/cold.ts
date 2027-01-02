// Server-only. The call script for somebody on a list (Stage 77), before they are a lead: a cold opening, the same nine
// steps, and one tap after the call. Nothing here calls or texts anyone by itself.
import type { SupabaseClient } from "@supabase/supabase-js";
import { pickTimes } from "@/modules/assistant/brain";
import { getDeps } from "@/modules/assistant/setup";
import { StaffError } from "@/modules/assistant/staff";
import { getLead } from "@/modules/assistant/store";
import { textNotReady, whyNoText } from "@/modules/assistant/texts";
import { bookable, bookForLead } from "@/modules/automation/bookForLead";
import { getOpenSlots } from "@/modules/automation/booking";
import { captureLead, type Lead } from "@/modules/automation/leads";
import { getAutomationSettings } from "@/modules/automation/settings";
import type { Fetch } from "@/modules/assistant/twilio";
import { dial, type Call } from "@/modules/calls/calls";
import { businessTypeFrom } from "@/modules/integrations/mapping";
import { submitContactInquiry } from "@/modules/marketing/data";
import { matchPeople } from "@/modules/outreach/importer";
import { isEmailAddress, prospectName, REMOVED_LABELS } from "@/modules/outreach/rules";
import { getProspect, listOf, mark, recordEvent, stopSequence } from "@/modules/outreach/state";
import type { Prospect } from "@/modules/outreach/types";
import { companyProblem, nameProblem, NO_ANSWERS, phoneKey, teamSizeLabel, tidyWebsite } from "@/modules/qualify/rules";
import { formatDateTime } from "@/shared/format";
import { ownerZone } from "@/shared/ownerTime";
import { formatPhone } from "@/shared/phone";
import { fields, getWords, type SavedSheet } from "./data";
import { readCallBack, readReason } from "./outcomes";
import { buildScript, countTries, OUTCOME_WORDS, type Facts, type Outcome, type Script, type Sheet } from "./script";

const HOUR = 3_600_000;
const need = <T,>({ data, error }: { data: unknown; error: unknown }): T => {
  if (error) throw error;
  return data as T;
};
const GONE = "That person is no longer there. Reload the page.";

type Notes = Partial<Sheet> & { savedAt?: string; heard?: Partial<Sheet> & { at?: string } };
const notesOf = (p: Prospect): Notes => (p.call_notes ?? {}) as Notes;

/** The list the call counts for: the one it was opened from, as long as they are on it, or else the one that led to them. */
export async function callList(admin: SupabaseClient, prospectId: string, asked: string | null): Promise<{ id: string; name: string; built_for: string | null } | null> {
  const on = asked ? need<{ list_id: string } | null>(await admin.from("outreach_list_members").select("list_id").eq("prospect_id", prospectId).eq("list_id", asked).maybeSingle()) : null;
  const id = on?.list_id ?? (await listOf(admin, prospectId));
  return id ? need(await admin.from("outreach_lists").select("id, name, built_for").eq("id", id).maybeSingle()) : null;
}

/** Why they may not be called, or null. Asked again at every button, since a page can be open for hours. */
export async function whyNotCall(admin: SupabaseClient, p: Prospect): Promise<string | null> {
  if (!p.phone) return "There is no phone number on file for them.";
  if (p.unsubscribed_at) return "They asked for no more contact.";
  if (p.complained_at) return "They reported an email from us as spam.";
  if (p.not_a_fit_at) return "They are marked as not a fit.";
  const stop = need<{ reason: string } | null>(await admin.from("call_stops").select("reason").eq("phone", p.phone).maybeSingle());
  if (stop) return stop.reason === "do_not_call" ? "This number is marked do not call." : "This number is marked as not a fit.";
  const mail = p.email ? need<{ reason: string } | null>(await admin.from("email_stops").select("reason").eq("email", p.email).maybeSingle()) : null;
  return mail && mail.reason !== "bounced" ? "They are on the stop list." : null;
}

const pastCalls = async (admin: SupabaseClient, id: string) => need<{ outcome: Outcome | null; outcome_at: string | null }[]>(await admin.from("calls").select("id, outcome, outcome_at").eq("prospect_id", id).not("outcome", "is", null).order("outcome_at", { ascending: false }).order("id"));

/** Texts need the agreement on a form of their own, so this opens only when their number belongs to a lead who ticked it. */
async function texting(admin: SupabaseClient, p: Prospect): Promise<{ off: string | null; orgId: string | null }> {
  const deps = await getDeps(admin);
  if (await textNotReady(admin, deps.settings)) return { off: "Texting is off until Twilio is connected and your registration is approved.", orgId: null };
  if (!deps.settings.text_on) return { off: "Texting is switched off in Settings > Assistant.", orgId: null };
  const key = phoneKey(p.phone);
  const lead = (await getLead(admin, p.lead_id)) ?? (key ? need<Lead | null>(await admin.from("leads").select("*").eq("phone_key", key).not("consent_at", "is", null).order("created_at", { ascending: false }).limit(1).maybeSingle()) : null);
  const why = lead ? await whyNoText(admin, lead) : "They never agreed to texts";
  return { off: why && `${why}.`, orgId: lead?.org_id ?? null };
}

export type ColdScript = SavedSheet & { prospect: Prospect; facts: Facts; script: Script; tries: number; textOff: string | null; textOrg: string | null; list: { id: string; name: string } | null; /** Why they may not be called. */ stopped: string | null };
export async function getColdScript(admin: SupabaseClient, id: string, listId: string | null, now = new Date()): Promise<ColdScript | null> {
  const p = await getProspect(admin, { id });
  if (!p) return null;
  const [list, words, settings, past, text, stopped] = await Promise.all([callList(admin, p.id, listId), getWords(admin), getAutomationSettings(admin), pastCalls(admin, p.id), texting(admin, p), whyNotCall(admin, p)]);
  const zone = ownerZone();
  const facts: Facts = {
    contactName: [p.first_name, p.last_name].filter(Boolean).join(" ") || null, company: p.company ?? "", cameAt: null, zone, zoneKnown: false, ownerZone: zone, ad: null, adSetId: null, score: null, band: null, weakest: [], assessed: false, hurts: null,
    businessType: businessTypeFrom(p.industry ?? undefined).businessType, businessTypeLabel: p.industry, teamLabel: p.team_size ? (teamSizeLabel(p.team_size) ?? p.team_size) : p.employee_count ? String(p.employee_count) : null,
    times: pickTimes(await getOpenSlots(admin, settings), zone, "", "any").slice(0, 2), phone: p.phone, email: p.email,
    cold: { list: list?.name ?? null, forWhat: list?.built_for ?? null, whyFit: p.why_fit, place: [p.city, p.state].filter(Boolean).join(", ") || null },
  };
  const notes = notesOf(p);
  return {
    prospect: p, facts, script: buildScript(words, facts, now), sheet: fields(notes), savedAt: notes.savedAt ?? null, heard: notes.heard ? { ...fields(notes.heard), at: notes.heard.at ?? null } : null,
    tries: countTries(past, zone).tries, textOff: text.off, textOrg: text.orgId, list, stopped,
  };
}

export async function saveColdSheet(admin: SupabaseClient, id: string, sheet: Sheet): Promise<void> {
  const p = await getProspect(admin, { id });
  if (!p) throw new StaffError(GONE);
  need(await admin.from("outreach_prospects").update({ call_notes: { ...sheet, savedAt: new Date().toISOString() } }).eq("id", p.id));
}

/** Rings the owner's phone first, like any call from COMPASS. */
export async function callProspect(admin: SupabaseClient, id: string, listId: string | null, userId: string, send?: Fetch): Promise<Call> {
  const p = await getProspect(admin, { id });
  if (!p) throw new StaffError(GONE);
  const why = await whyNotCall(admin, p);
  if (why) throw new StaffError(why);
  const lead = await getLead(admin, p.lead_id);
  return dial(admin, { org_id: lead?.org_id ?? null, lead_id: lead?.id ?? null, prospect_id: p.id, list_id: (await callList(admin, p.id, listId))?.id ?? null }, p.phone, userId, send);
}

/** On the call COMPASS placed in the last 12 hours, or on a row of its own for a call from your own phone. */
async function log(admin: SupabaseClient, p: Prospect, listId: string | null, userId: string, outcome: Outcome, callBackAt: string | null, now: Date, detail: string | null = null): Promise<void> {
  const at = now.toISOString();
  const set = { outcome, outcome_at: at, call_back_at: callBackAt };
  const [last] = need<{ id: string; outcome: Outcome | null }[]>(await admin.from("calls").select("id, outcome").eq("prospect_id", p.id).gte("started_at", new Date(now.getTime() - 12 * HOUR).toISOString()).order("started_at", { ascending: false }).limit(1));
  if (last && !last.outcome) need(await admin.from("calls").update({ ...set, list_id: listId }).eq("id", last.id));
  else need(await admin.from("calls").insert({ prospect_id: p.id, list_id: listId, direction: "out", phone: (p.phone!.startsWith("+1") ? phoneKey(p.phone) : null) ?? p.phone!.replace(/\D/g, ""), status: outcome === "no_answer" ? "no_answer" : "completed", started_by: userId, started_at: at, ended_at: at, own_phone: true, ...set }));
  await recordEvent(admin, p.id, null, outcome === "do_not_call" || outcome === "not_a_fit" ? outcome : "called", detail ?? OUTCOME_WORDS[outcome]);
}
const stopCalls = async (admin: SupabaseClient, p: Prospect, reason: "do_not_call" | "not_a_fit", userId: string) =>
  // "Do not call" is the stronger word and is never written over.
  void need(await admin.from("call_stops").upsert({ phone: p.phone, reason, prospect_id: p.id, created_by: userId }, { onConflict: "phone", ignoreDuplicates: reason === "not_a_fit" }));

/** They said yes to a walkthrough: a business at Call booked, whose source is the list by its name. */
async function book(admin: SupabaseClient, p: Prospect, list: { id: string; name: string } | null, body: Record<string, unknown>, at: number): Promise<{ startsAt: string; emails: string[]; lead: Lead }> {
  const word = (k: string, max: number) => (typeof body[k] === "string" ? (body[k] as string).replace(/\s+/g, " ").trim().slice(0, max) : "");
  const [fullName, companyName, email] = [word("name", 120), word("company", 160), word("email", 200).toLowerCase()];
  if (nameProblem(fullName)) throw new StaffError("Write their name.");
  if (companyProblem(companyName)) throw new StaffError("Write the name of their business.");
  if (email && !isEmailAddress(email)) throw new StaffError("That email address isn't valid. Correct it, or leave it empty.");
  const startsAt = new Date(at).toISOString();
  if (!(await getOpenSlots(admin, await getAutomationSettings(admin))).includes(startsAt)) throw new StaffError("That time was just taken. Reload the page and pick another one.");
  const [known] = await matchPeople(admin, [{ email, phone: p.phone }]);
  const why = (email && known.email_id !== p.id && (known.email_why ?? (known.email_id ? "prospect" : null))) || known.phone_why;
  if (why === "bounced") throw new StaffError("Emails to that address came back before. Use another one, or leave it empty.");
  if (why) throw new StaffError(why === "prospect" ? "That email address belongs to somebody else on your lists. Use another one, or leave it empty." : `They can't become a new lead. In COMPASS already: ${REMOVED_LABELS[why]}.`);

  const phone = formatPhone(p.phone!);
  const answers = { ...NO_ANSWERS, website: tidyWebsite(p.website), ...(p.industry ? businessTypeFrom(p.industry) : {}) };
  const notes = notesOf(p);
  const { organizationId } = await submitContactInquiry(admin, { companyName, fullName, email, phone, answers, employeeCount: p.employee_count, revenueRange: "", biggestProblem: notes.hurts ?? "", whatTheyWantBuilt: notes.wants ?? "", timeline: "", source: "phone call" });
  const lead = await captureLead(admin, {
    orgId: organizationId, origin: "call", fullName, email, companyName, phone, answers, visitId: null, page: null, listId: list?.id ?? null,
    touch: { first_source: list?.name ?? "Phone call", utm_source: list ? "list" : null, utm_medium: null, utm_campaign: list?.name ?? null, utm_content: null },
  });
  // From here on they are a business, with everything said before.
  need(await admin.from("outreach_prospects").update({ lead_id: lead.id, ...(email && !p.email ? { email } : {}) }).eq("id", p.id));
  await stopSequence(admin, p.id, "They booked a walkthrough on the phone");
  need(await admin.from("calls").update({ org_id: organizationId, lead_id: lead.id }).eq("prospect_id", p.id));
  if (Object.values(fields(notes)).some(Boolean)) need(await admin.from("call_sheets").upsert({ org_id: organizationId, ...fields(notes), saved_at: notes.savedAt ?? null }, { onConflict: "org_id" }));
  try {
    const booked = await bookForLead(admin, await bookable(admin, lead.id, true), startsAt);
    return { startsAt: booked.startsAt, emails: booked.emails, lead };
  } catch (err) {
    if (err instanceof StaffError) throw new StaffError(`They are a lead now, but the call isn't booked. ${err.message} Open the business to book it.`);
    throw err;
  }
}

export async function recordColdOutcome(admin: SupabaseClient, id: string, askedList: string | null, userId: string, body: Record<string, unknown>, now = new Date()): Promise<{ message: string; emails: string[]; slots?: string[] }> {
  const p = await getProspect(admin, { id });
  if (!p) throw new StaffError(GONE);
  if (p.lead_id) throw new StaffError("They are a lead now. Reload the page to open the business.");
  if (body.slots) return { message: "", emails: [], slots: await getOpenSlots(admin, await getAutomationSettings(admin)) };
  const why = await whyNotCall(admin, p);
  if (why) throw new StaffError(why);
  const list = await callList(admin, p.id, askedList);
  const save = (outcome: Outcome, callBackAt: string | null = null, detail: string | null = null) => log(admin, p, list?.id ?? null, userId, outcome, callBackAt, now, detail);

  switch (body.outcome) {
    case "booked": {
      const at = typeof body.at === "string" ? Date.parse(body.at) : NaN;
      if (Number.isNaN(at)) throw new StaffError("Pick the time of the walkthrough.");
      const done = await book(admin, p, list, body, at);
      await save("booked", null, `Walkthrough booked for ${formatDateTime(done.startsAt)}`);
      need(await admin.from("calls").update({ org_id: done.lead.org_id, lead_id: done.lead.id }).eq("prospect_id", p.id));
      return { message: `Booked for ${formatDateTime(done.startsAt)}. ${done.lead.email ? "The invite is on its way." : "They get no invite, since there is no email address."} They are a lead now: reload the page to open the business.`, emails: done.emails };
    }
    case "call_back": {
      const when = readCallBack(body, now);
      await save("call_back", when, `Call back ${formatDateTime(when)}`);
      return { message: `Saved. They will be under Do next on your Dashboard: ${formatDateTime(when)}.`, emails: [] };
    }
    case "not_a_fit": {
      const reason = readReason(body);
      await mark(admin, p, "not_a_fit_at", "Not a fit", "disqualified");
      need(await admin.from("outreach_prospects").update({ not_a_fit_reason: reason }).eq("id", p.id));
      await stopCalls(admin, p, "not_a_fit", userId);
      await save("not_a_fit", null, reason);
      return { message: "Marked as not a fit. They won't be emailed or called again.", emails: [] };
    }
    case "do_not_call":
      await stopCalls(admin, p, "do_not_call", userId);
      await save("do_not_call", null, formatPhone(p.phone!));
      return { message: "Marked do not call. This number won't be called again, whatever list it comes in on.", emails: [] };
    case "no_answer": {
      await save("no_answer");
      const { tries } = countTries(await pastCalls(admin, p.id), ownerZone());
      return { message: `Logged. That is try ${tries}.`, emails: [] };
    }
    default:
      throw new StaffError("Choose what came of the call.");
  }
}

export const coldName = (p: Prospect) => ({ name: [p.first_name, p.last_name].filter(Boolean).join(" "), company: p.company ?? "", email: p.email ?? "", title: prospectName(p) });
