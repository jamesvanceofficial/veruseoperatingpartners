// Server-only. Conversations and their messages: one per lead and channel.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newToken, notifyOwner } from "@/modules/automation/email";
import { isToken, isUuid, type Lead } from "@/modules/automation/leads";
import { renderEmail } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { isTurnedAway } from "@/modules/opportunities/disqualify";
import { CHANNEL_LABELS, type Channel, type Sender } from "./rules";
import type { Conversation, Message, MessageStatus } from "./types";

const iso = () => new Date().toISOString();

async function one<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T | null> {
  const { data, error } = await query;
  if (error) throw error;
  return (data as T) ?? null;
}

export const getConversation = async (admin: SupabaseClient, id: string): Promise<Conversation | null> => (isUuid(id) ? one<Conversation>(admin.from("assistant_conversations").select("*").eq("id", id).maybeSingle()) : null);
export const getByToken = async (admin: SupabaseClient, token: unknown): Promise<Conversation | null> => (isToken(token) ? one<Conversation>(admin.from("assistant_conversations").select("*").eq("token", token).maybeSingle()) : null);
export const getForLead = (admin: SupabaseClient, leadId: string, channel: Channel): Promise<Conversation | null> =>
  one<Conversation>(admin.from("assistant_conversations").select("*").eq("lead_id", leadId).eq("channel", channel).order("created_at", { ascending: false }).limit(1).maybeSingle());
export const getLead = (admin: SupabaseClient, id: string | null): Promise<Lead | null> => (id ? one<Lead>(admin.from("leads").select("*").eq("id", id).maybeSingle()) : Promise.resolve(null));

export async function startConversation(admin: SupabaseClient, channel: Channel, row: Partial<Conversation>): Promise<Conversation> {
  // A business staff took over stays theirs on every channel (Stage 70).
  const mine = row.org_id ? await one<{ taken_over_at: string | null; taken_over_by: string | null }>(admin.from("business_threads").select("taken_over_at, taken_over_by").eq("org_id", row.org_id).maybeSingle()) : null;
  const { data, error } = await admin.from("assistant_conversations").insert({ channel, token: newToken(), ...(mine?.taken_over_at ? mine : {}), ...row }).select("*").single();
  if (error) throw error;
  return data as Conversation;
}

export async function update(admin: SupabaseClient, id: string, change: Partial<Conversation> & { taken_over_by?: string | null }): Promise<void> {
  const { error } = await admin.from("assistant_conversations").update(change).eq("id", id);
  if (error) throw error;
}

export async function listMessages(admin: SupabaseClient, conversationId: string): Promise<Message[]> {
  const { data, error } = await admin.from("assistant_messages").select("*").eq("conversation_id", conversationId).order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Message[];
}

/** Saves one message. Null when the provider already gave us this one. */
export async function addMessage(admin: SupabaseClient, c: Conversation, sender: Sender, body: string, extra: { status?: MessageStatus; provider_id?: string | null } = {}): Promise<Message | null> {
  const { data, error } = await admin.from("assistant_messages").insert({ conversation_id: c.id, sender, body: body.slice(0, 8000), status: extra.status ?? (sender === "lead" ? "received" : "sent"), provider_id: extra.provider_id ?? null }).select("*").single();
  if (error?.code === "23505") return null;
  if (error) throw error;
  if (sender === "note") return data as Message;
  const now = iso();
  if (sender === "lead") {
    const fresh = await getConversation(admin, c.id);
    await update(admin, c.id, { last_message_at: now, unread: (fresh?.unread ?? 0) + 1, ...(fresh?.first_inbound_at ? {} : { first_inbound_at: now }) });
  } else await update(admin, c.id, { last_message_at: now });
  return data as Message;
}

/** Whether the assistant may write to this person at all: never to a disqualified, Lost, quiet or waiting-for-review business. */
export async function whyNot(admin: SupabaseClient, lead: Lead): Promise<string | null> {
  if (lead.quiet) return "They were added with an API key";
  if (await isTurnedAway(admin, lead)) return "They are not a fit, or waiting for your review";
  if (!lead.opportunity_id) return "They have no pipeline record";
  const deal = await one<{ stage: string }>(admin.from("opportunities").select("stage").eq("id", lead.opportunity_id).maybeSingle());
  return !deal || deal.stage === "lost" ? "The business is marked Lost" : null;
}

/** An email to the owner about one conversation. Never fails the caller. */
export async function tellOwner(admin: SupabaseClient, key: string, subject: string, body: string[], c: Conversation | null, lead?: Lead | null): Promise<void> {
  const last = c ? (await listMessages(admin, c.id)).filter((m) => m.sender !== "note").slice(-6) : [];
  const who = { assistant: "Assistant", owner: "You", lead: lead?.full_name ?? "Visitor", note: "" };
  const { html, text } = renderEmail(
    {
      subject,
      body: [...body, ...last.map((m) => `${who[m.sender]}: ${m.body.slice(0, 600)}`)],
      facts: c ? [["Channel", CHANNEL_LABELS[c.channel]], ...(lead ? ([["Business", lead.company_name], ["Email", lead.email]] as [string, string][]) : [])] : undefined,
      button: c ? { label: "Open the conversation", url: `${SITE_URL}/conversations/${c.id}` } : { label: "Open the assistant's settings", url: `${SITE_URL}/settings/assistant` },
    },
    null
  );
  const failure = await notifyOwner(admin, key, { subject, html, text });
  if (failure) console.error(`[assistant] owner notice not sent: ${failure}`);
}

const nameOf = (lead: Lead | null) => (lead ? `${lead.full_name}, ${lead.company_name}` : "a website visitor");

/** Marks a conversation for the owner and tells them, once until it is handed back. */
export async function needsOwner(admin: SupabaseClient, c: Conversation, reason: string, lead: Lead | null): Promise<void> {
  const { data, error } = await admin.from("assistant_conversations").update({ status: "needs_you", status_reason: reason }).eq("id", c.id).neq("status", "needs_you").select("id");
  if (error) throw error;
  if (!data?.length) return;
  await tellOwner(admin, `assistant-needs-${c.id}-${Date.now()}`, `Needs you: ${nameOf(lead)}`, [`${reason}. The assistant has stepped back from this conversation. It is yours now.`], c, lead);
}

export async function bookedNotice(admin: SupabaseClient, c: Conversation, lead: Lead | null, when: string): Promise<void> {
  await tellOwner(admin, `assistant-booked-${c.id}-${Date.now()}`, `The assistant booked a call: ${nameOf(lead)}`, [`Booked for ${when}. The usual confirmation went out as well.`], c, lead);
}
