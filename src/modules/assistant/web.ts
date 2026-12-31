// Server-only. The website chat. The browser holds one random key; it is the
// only thing that opens a conversation, and it never comes from an address bar.
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverEmail } from "@/modules/automation/email";
import { getLeadByToken, isUuid, type Lead } from "@/modules/automation/leads";
import { isTimeZone } from "@/modules/automation/time";
import type { ProspectRef } from "@/modules/outreach/state";
import type { Consent } from "@/modules/qualify/consent";
import { takeLead } from "@/modules/qualify/intake";
import { getSubmission } from "@/modules/qualify/repeat";
import { isQualified, type Answers } from "@/modules/qualify/rules";
import { publicPath } from "@/modules/tracking/paths";
import { respond, sayOnPage, type Deps } from "./brain";
import { inTurn } from "./limits";
import { fill, type Sender } from "./rules";
import { leadSourceName, visitSource } from "./source";
import { addMessage, getByToken, getConversation, getForLead, listMessages, startConversation, update, whyNot } from "./store";
import type { Conversation } from "./types";

export type ChatLine = { id: string; from: "assistant" | "owner" | "lead"; text: string };
export type ChatState = { token: string; name: string; lines: ChatLine[]; hasDetails: boolean; form: boolean; closed: boolean; waitingForOwner: boolean; booked: boolean };

const PER_HOUR = 40;
const LONGEST = 1500;

async function view(admin: SupabaseClient, id: string, name: string, extra: { form?: boolean; closed?: boolean } = {}): Promise<ChatState> {
  const c = (await getConversation(admin, id))!;
  const lines = (await listMessages(admin, id)).filter((m) => m.sender !== "note").map((m) => ({ id: m.id, from: m.sender as Exclude<Sender, "note">, text: m.body }));
  return { token: c.token, name, lines, hasDetails: Boolean(c.lead_id), form: Boolean(extra.form) && !c.lead_id, closed: Boolean(extra.closed) || c.status === "stopped", waitingForOwner: Boolean(c.taken_over_at) || c.status === "needs_you", booked: c.status === "booked" };
}

/** Who a private token from this browser belongs to: the lead itself, or a repeat form by someone we can't be sure is them. */
async function known(admin: SupabaseClient, token: unknown): Promise<{ lead: Lead; submissionId: string | null; canBook: boolean } | null> {
  if (typeof token !== "string") return null;
  const lead = await getLeadByToken(admin, token);
  if (lead) return { lead, submissionId: null, canBook: isQualified(lead.business_role) !== false };
  const repeat = await getSubmission(admin, token);
  return repeat ? { lead: repeat.lead, submissionId: repeat.submission.id, canBook: isQualified(repeat.submission.business_role) !== false } : null;
}

export type OpenInput = { token?: unknown; leadToken?: unknown; visitId?: unknown; page?: unknown; timeZone?: unknown };

/** Opens the chat: the one this browser already has, the one this lead already has, or a new one with the opening line. */
export async function openChat(admin: SupabaseClient, deps: Deps, input: OpenInput): Promise<ChatState | null> {
  const name = deps.settings.name;
  const person = await known(admin, input.leadToken);
  if (person && (await whyNot(admin, person.lead))) return null;
  let c = await getByToken(admin, input.token);
  if (c?.channel !== "web") c = null;
  // A browser that has since filled in a form belongs to that lead from now on.
  if (c && person && !c.lead_id) await update(admin, c.id, await linked(admin, person));
  if (c && person && c.lead_id && c.lead_id !== person.lead.id) c = null;
  if (!c && person && !person.submissionId) {
    const theirs = await getForLead(admin, person.lead.id, "web");
    if (theirs?.verified) c = theirs;
  }
  if (c) return view(admin, c.id, name);
  const page = typeof input.page === "string" ? publicPath(input.page) : null;
  const visitId = isUuid(input.visitId) ? input.visitId : null;
  const fresh = await startConversation(admin, "web", { visit_id: visitId, page, time_zone: isTimeZone(input.timeZone) ? input.timeZone : null, source: await visitSource(admin, visitId), ...(person ? await linked(admin, person) : {}) });
  await sayOnPage(admin, fresh, fill(deps.settings.web_opening, { name }));
  return view(admin, fresh.id, name);
}

const linked = async (admin: SupabaseClient, p: { lead: Lead; submissionId: string | null; canBook: boolean }): Promise<Partial<Conversation>> => ({
  lead_id: p.lead.id,
  org_id: p.lead.org_id,
  submission_id: p.submissionId,
  verified: !p.submissionId,
  can_book: p.canBook,
  source: await leadSourceName(admin, p.lead),
});

export class ChatError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
const GONE = "This chat has ended. Reload the page to start a new one.";

async function mine(admin: SupabaseClient, token: unknown): Promise<Conversation> {
  const c = await getByToken(admin, token);
  if (!c || c.channel !== "web") throw new ChatError(GONE, 404);
  return c;
}

export const readChat = async (admin: SupabaseClient, deps: Deps, token: unknown): Promise<ChatState> => view(admin, (await mine(admin, token)).id, deps.settings.name);

/** One message from a visitor, and the answer to it. The message is saved before anything else, so a restart never loses it. */
export async function sendChat(admin: SupabaseClient, deps: Deps, token: unknown, text: unknown): Promise<ChatState> {
  const c = await mine(admin, token);
  const body = typeof text === "string" ? text.trim().slice(0, LONGEST) : "";
  if (!body) throw new ChatError("Write a message first.", 400);
  if (c.status === "stopped") return view(admin, c.id, deps.settings.name, { closed: true });
  const hourAgo = Date.now() - 3_600_000;
  if ((await listMessages(admin, c.id)).filter((m) => m.sender === "lead" && Date.parse(m.created_at) > hourAgo).length >= PER_HOUR) throw new ChatError("That's a lot of messages at once. Please wait a little, or write to us on the Contact page.", 429);
  await addMessage(admin, c, "lead", body);
  return answer(admin, deps, c);
}

/** Answers whatever is waiting. Also used for a message a restart left without an answer. */
export async function answer(admin: SupabaseClient, deps: Deps, c: Conversation): Promise<ChatState> {
  return inTurn(c.id, async () => {
    // Two quick messages: the answer to the last one covers both.
    const spoken = (await listMessages(admin, c.id)).filter((m) => m.sender === "lead" || m.sender === "assistant" || m.sender === "owner");
    if (spoken.at(-1)?.sender !== "lead") return view(admin, c.id, deps.settings.name);
    const outcome = await respond(admin, c, deps);
    if (outcome.reply) await sayOnPage(admin, c, outcome.reply);
    return view(admin, c.id, deps.settings.name, outcome);
  });
}

export type Details = { fullName: string; companyName: string; email: string; phone: string; answers: Answers; consent: Consent; siteOrigin: string; page: unknown; visitId: unknown; timeZone: unknown; ref: ProspectRef | null };

const NOT_A_FIT = "Thank you for telling me. VERUS works with the people who own or run the business, so I can't set up a call for you. The free assessment is yours to use, and you're welcome to share it with whoever runs the company.";
const IN_REVIEW = "Thank you. James has your details and will follow up with you himself.";

/** The form inside the chat: the same questions, checks and sorting as every lead form. Returns whether a new lead may be reported to the ad tags. */
export async function saveDetails(admin: SupabaseClient, deps: Deps, token: unknown, d: Details): Promise<{ state: ChatState; newLead: boolean }> {
  const c = await mine(admin, token);
  if (c.lead_id) return { state: await view(admin, c.id, deps.settings.name), newLead: false };
  const said = (await listMessages(admin, c.id)).filter((m) => m.sender === "lead").map((m) => m.body).join(" / ").slice(0, 1000);
  const { lead, submission, qualified, review, canBook, emailId } = await takeLead(
    admin,
    { fullName: d.fullName, companyName: d.companyName, email: d.email, phone: d.phone, revenueRange: "", employeeCount: null, biggestProblem: said, whatTheyWantBuilt: "", timeline: "", answers: d.answers },
    { origin: "chat", siteOrigin: d.siteOrigin, visitId: d.visitId, page: d.page, consent: d.consent, timeZone: d.timeZone, ref: d.ref }
  );
  if (emailId) void deliverEmail(admin, emailId);
  if (!lead) throw new ChatError("That didn't go through. Please try again in a moment.", 500);
  await update(admin, c.id, { lead_id: lead.id, org_id: lead.org_id, submission_id: submission?.id ?? null, verified: !submission, can_book: canBook, ...(isTimeZone(d.timeZone) ? { time_zone: d.timeZone } : {}) });
  const newLead = qualified === true && !review && !submission;
  if (!canBook) {
    await sayOnPage(admin, c, qualified === false ? NOT_A_FIT : IN_REVIEW);
    if (qualified === false) await update(admin, c.id, { status: "stopped", status_reason: "Not an owner or manager" });
    else await update(admin, c.id, { status: "needs_you", status_reason: "Waiting for your review" });
    return { state: await view(admin, c.id, deps.settings.name), newLead };
  }
  await addMessage(admin, c, "note", "They filled in the details form and may book a call. Thank them by first name and offer times.");
  const now = (await getConversation(admin, c.id))!;
  if (now.status === "needs_you") {
    await sayOnPage(admin, c, "Thank you. James has your details and will follow up with you himself.");
    return { state: await view(admin, c.id, deps.settings.name), newLead };
  }
  const outcome = await inTurn(c.id, () => respond(admin, now, deps));
  if (outcome.reply) await sayOnPage(admin, now, outcome.reply);
  return { state: await view(admin, c.id, deps.settings.name, outcome), newLead };
}
