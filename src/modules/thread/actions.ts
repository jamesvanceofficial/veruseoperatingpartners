// Server-only. What staff do in a thread (Stage 70): answer by text, email or chat, write a note, have
// the assistant draft an answer, take over and hand back. A thread is one business, or one website
// chat whose visitor hasn't said who they are.
import type { SupabaseClient } from "@supabase/supabase-js";
import { WriteError, writeMessage } from "@/modules/assistant/brain";
import { sendMail } from "@/modules/assistant/emails";
import { getDeps } from "@/modules/assistant/setup";
import { leadSourceName } from "@/modules/assistant/source";
import { handBack, reply, StaffError, takeOver } from "@/modules/assistant/staff";
import { addMessage, getForLead, getLead, startConversation, update, whyNot } from "@/modules/assistant/store";
import { textNotReady, whyNoText } from "@/modules/assistant/texts";
import { deliverEmail, queueEmail } from "@/modules/automation/email";
import { isUuid, type Lead } from "@/modules/automation/leads";
import { firstName } from "@/modules/automation/templates";
import { getThreadRow, saidSoFar } from "./data";

const rows = <T,>({ data, error }: { data: unknown; error: unknown }): T[] => {
  if (error) throw error;
  return (data as T[] | null) ?? [];
};

export type ThreadKey = { key: string; orgId: string | null; conversationId: string | null };
export function readKey(raw: string): ThreadKey | null {
  const key = decodeURIComponent(raw);
  const chat = key.startsWith("chat:");
  const id = chat ? key.slice(5) : key;
  return !isUuid(id) ? null : chat ? { key, orgId: null, conversationId: id } : { key, orgId: id, conversationId: null };
}

type Person = { id: string; name: string; contact_name: string | null; email: string | null; phone: string | null; lead: Lead | null };
async function personOf(admin: SupabaseClient, orgId: string): Promise<Person> {
  const [b] = rows<{ org_id: string; name: string; contact_name: string | null; email: string | null; phone: string | null; lead_id: string | null }>(await admin.from("v_businesses").select("org_id, name, contact_name, email, phone, lead_id").eq("org_id", orgId));
  if (!b) throw new StaffError("That business is no longer there. Reload the page.");
  return { id: b.org_id, name: b.name, contact_name: b.contact_name, email: b.email, phone: b.phone, lead: await getLead(admin, b.lead_id) };
}

const conversationsOf = async (admin: SupabaseClient, t: ThreadKey) =>
  rows<{ id: string; channel: string; status: string; taken_over_at: string | null }>(t.orgId ? await admin.from("assistant_conversations").select("id, channel, status, taken_over_at").eq("org_id", t.orgId).order("last_message_at", { ascending: false }) : await admin.from("assistant_conversations").select("id, channel, status, taken_over_at").eq("id", t.conversationId!));

/** What each way of answering needs before it works here. Null: it works. */
export type Ways = { text: string | null; email: string | null; chat: string | null; draft: string | null; /** Nothing to set up would change it, so no button to Settings. */ textIsTheirs: boolean; phone: string | null };
export async function waysToReply(admin: SupabaseClient, t: ThreadKey): Promise<Ways> {
  const [deps, conversations] = await Promise.all([getDeps(admin), conversationsOf(admin, t)]);
  const draft = deps.ask ? null : "Drafting is off until the AI model is connected.";
  const chat = conversations.some((c) => c.channel === "web" && c.status !== "stopped") ? null : "They haven't used the website chat.";
  if (!t.orgId) return { text: "They haven't left a phone number.", email: "They haven't left an email address.", chat, draft, textIsTheirs: true, phone: null };
  const p = await personOf(admin, t.orgId);
  const off = (await textNotReady(admin, deps.settings)) ? "Texting is off until Twilio is connected and your registration is approved." : deps.settings.text_on ? null : "Texting is switched off in Settings > Assistant.";
  const theirs = p.lead ? await whyNoText(admin, p.lead) : "They never agreed to texts";
  return { text: off ?? (theirs ? `${theirs}.` : null), email: await noEmail(admin, p), chat, draft, textIsTheirs: !off, phone: p.phone };
}

async function noEmail(admin: SupabaseClient, p: Person): Promise<string | null> {
  if (!p.email) return "There is no email address on file for them.";
  const why = p.lead ? await whyNot(admin, p.lead) : null;
  return why && why !== "They have no pipeline record" ? `${why}.` : null;
}

/** Once staff answer by hand, the assistant doesn't answer as well. */
async function mine(admin: SupabaseClient, t: ThreadKey, userId: string): Promise<string> {
  const row = await getThreadRow(admin, t.key);
  if (!row?.assistant_on) return "";
  await take(admin, t, userId);
  return " You've taken over, so the assistant stays quiet until you hand it back.";
}

export async function take(admin: SupabaseClient, t: ThreadKey, userId: string): Promise<void> {
  for (const c of await conversationsOf(admin, t)) if (!c.taken_over_at) await takeOver(admin, c.id, userId);
  if (t.orgId) rows(await admin.from("business_threads").upsert({ org_id: t.orgId, taken_over_at: new Date().toISOString(), taken_over_by: userId }, { onConflict: "org_id" }));
}
export async function giveBack(admin: SupabaseClient, t: ThreadKey): Promise<void> {
  for (const c of await conversationsOf(admin, t)) if (c.status !== "stopped") await handBack(admin, c.id);
  if (t.orgId) rows(await admin.from("business_threads").upsert({ org_id: t.orgId, taken_over_at: null, taken_over_by: null }, { onConflict: "org_id" }));
}

/** "Nothing to answer": takes the thread off the waiting list until they write again. */
export async function markAnswered(admin: SupabaseClient, t: ThreadKey, userId: string): Promise<void> {
  if (t.orgId) rows(await admin.from("business_threads").upsert({ org_id: t.orgId, answered_at: new Date().toISOString(), answered_by: userId }, { onConflict: "org_id" }));
  for (const c of await conversationsOf(admin, t)) if (c.status === "needs_you") await update(admin, c.id, { status: "active", status_reason: null, unread: 0 });
}

const words = (v: unknown, max: number): string => {
  const body = typeof v === "string" ? v.trim() : "";
  if (!body) throw new StaffError("Write a message first.");
  if (body.length > max) throw new StaffError("That message is too long.");
  return body;
};

export async function sendTextTo(admin: SupabaseClient, t: ThreadKey, userId: string, raw: unknown): Promise<string> {
  const body = words(raw, 1500);
  const ways = await waysToReply(admin, t);
  if (ways.text || !t.orgId) throw new StaffError(`Not sent. ${ways.text}`);
  const lead = (await personOf(admin, t.orgId)).lead!;
  const taken = await mine(admin, t, userId);
  const c = (await getForLead(admin, lead.id, "text")) ?? (await startConversation(admin, "text", { lead_id: lead.id, org_id: lead.org_id, verified: true, can_book: true, time_zone: lead.time_zone ?? null, source: await leadSourceName(admin, lead), page: lead.conversion_page }));
  if (c.status === "stopped") throw new StaffError("Not sent. They asked us to stop texting.");
  await addMessage(admin, c, "owner", body, { status: "queued" });
  return `On its way. Texts go out between 8 AM and 9 PM where they live.${taken}`;
}

export async function sendEmailTo(admin: SupabaseClient, t: ThreadKey, userId: string, raw: unknown, rawSubject: unknown): Promise<string> {
  const body = words(raw, 5000);
  const subject = typeof rawSubject === "string" ? rawSubject.replace(/\s+/g, " ").trim() : "";
  if (!subject || subject.length > 150) throw new StaffError("Give the email a subject of up to 150 characters.");
  const ways = await waysToReply(admin, t);
  if (ways.email || !t.orgId) throw new StaffError(`Not sent. ${ways.email}`);
  const p = await personOf(admin, t.orgId);
  const taken = await mine(admin, t, userId);
  if (p.lead?.email) {
    const c = (await getForLead(admin, p.lead.id, "email")) ?? (await startConversation(admin, "email", { lead_id: p.lead.id, org_id: p.lead.org_id, verified: true, can_book: true, time_zone: p.lead.time_zone ?? null, source: await leadSourceName(admin, p.lead), page: p.lead.conversion_page }));
    if (!(await sendMail(admin, c, p.lead, "owner", body, { name: "James Vance", subject, kind: "assistant_owner" }))) throw new StaffError("That didn't go through. Try again.");
    return `Sent.${taken}`;
  }
  const first = p.contact_name ? firstName(p.contact_name) : null;
  const id = await queueEmail(admin, { key: `owner_email:${crypto.randomUUID()}`, kind: "owner_email", audience: "client", to: p.email!, orgId: p.id, content: { subject, body: [first ? `Hi ${first},` : "Hi,", ...body.split(/\n{2,}/)] }, expiresAt: new Date(Date.now() + 86_400_000) });
  if (!id) throw new StaffError("That didn't go through. Try again.");
  await deliverEmail(admin, id);
  return `Sent.${taken}`;
}

export async function sendChatTo(admin: SupabaseClient, t: ThreadKey, userId: string, raw: unknown): Promise<string> {
  const body = words(raw, 5000);
  const chat = (await conversationsOf(admin, t)).find((c) => c.channel === "web" && c.status !== "stopped");
  if (!chat) throw new StaffError("Not sent. They haven't used the website chat.");
  await take(admin, t, userId);
  return reply(admin, chat.id, body);
}

export async function addNote(admin: SupabaseClient, t: ThreadKey, userId: string, raw: unknown): Promise<string> {
  const body = words(raw, 5000);
  if (!t.orgId) throw new StaffError("Notes can be added once they have left their details.");
  rows(await admin.from("communication_log").insert({ org_id: t.orgId, type: "note", subject: null, body, occurred_at: new Date().toISOString(), logged_by: userId }));
  return "Note saved. Only VERUS sees it.";
}

/** Words for staff to check. Nothing is sent or saved. */
export async function draftFor(admin: SupabaseClient, t: ThreadKey, channel: unknown): Promise<string> {
  const deps = await getDeps(admin);
  const said = await saidSoFar(admin, t.key);
  const p = t.orgId ? await personOf(admin, t.orgId) : null;
  const asked = [...said].reverse().find((l) => l.sender !== "note")?.sender === "lead";
  try {
    return await writeMessage(admin, deps, { lead: p?.lead ?? null, business: p?.name ?? "A website visitor", channel: channel === "text" || channel === "chat" ? "text" : "email", said, brief: asked ? "Answer the last thing they wrote, and give them one clear next step." : "Follow up on where things stand and give them one clear next step." });
  } catch (err) {
    if (err instanceof WriteError) throw new StaffError(`No draft. ${err.message}`);
    throw err;
  }
}
