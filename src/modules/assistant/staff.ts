// Server-only. What COMPASS shows about conversations, and what the owner does with them.
import type { SupabaseClient } from "@supabase/supabase-js";
import { zonedToUtc } from "@/modules/automation/time";
import { sendMail } from "./emails";
import type { Channel, Status } from "./rules";
import { getAssistantSettings } from "./settings";
import { addMessage, getConversation, getLead, listMessages, update, whyNot } from "./store";
import { textNotReady, whyNoText } from "./texts";
import type { Conversation, Message } from "./types";

/** Never the browser's key. */
const COLUMNS = "id, channel, lead_id, org_id, status, status_reason, taken_over_at, booked_at, source, page, unread, first_inbound_at, last_message_at, created_at";
export type ConversationRow = Pick<Conversation, "id" | "channel" | "lead_id" | "org_id" | "status" | "status_reason" | "taken_over_at" | "booked_at" | "source" | "page" | "unread" | "first_inbound_at" | "last_message_at" | "created_at"> & { lead: { full_name: string; company_name: string } | null };
const WITH_LEAD = `${COLUMNS}, lead:leads(full_name, company_name), organization:organizations(is_demo)`;

const real = (rows: unknown): ConversationRow[] => ((rows ?? []) as (ConversationRow & { organization: { is_demo: boolean } | null })[]).filter((r) => !r.organization?.is_demo);

/** Newest first. A chat somebody only opened, without writing, isn't a conversation yet. */
export async function listConversations(supabase: SupabaseClient, by: { status?: Status; channel?: Channel } = {}): Promise<ConversationRow[]> {
  let query = supabase.from("assistant_conversations").select(WITH_LEAD).or("first_inbound_at.not.is.null,channel.neq.web");
  if (by.status) query = query.eq("status", by.status);
  if (by.channel) query = query.eq("channel", by.channel);
  const { data, error } = await query.order("last_message_at", { ascending: false }).limit(300);
  if (error) throw error;
  return real(data);
}

export type Thread = { conversation: ConversationRow; messages: Pick<Message, "id" | "sender" | "body" | "status" | "error" | "created_at">[] };
async function threadOf(supabase: SupabaseClient, conversation: ConversationRow): Promise<Thread> {
  return { conversation, messages: (await listMessages(supabase, conversation.id)).map(({ id, sender, body, status, error, created_at }) => ({ id, sender, body, status, error, created_at })) };
}

export async function getThread(supabase: SupabaseClient, id: string): Promise<Thread | null> {
  const { data, error } = await supabase.from("assistant_conversations").select(WITH_LEAD).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? threadOf(supabase, data as unknown as ConversationRow) : null;
}

/** The business page: every conversation of one company, by channel. */
export async function listThreads(supabase: SupabaseClient, orgId: string): Promise<Thread[]> {
  const { data, error } = await supabase.from("assistant_conversations").select(WITH_LEAD).eq("org_id", orgId).order("channel", { ascending: false }).order("created_at", { ascending: false }).limit(20);
  if (error) throw error;
  return Promise.all(((data ?? []) as unknown as ConversationRow[]).map((c) => threadOf(supabase, c)));
}

export class StaffError extends Error {}

export async function takeOver(admin: SupabaseClient, id: string, userId: string): Promise<void> {
  await must(admin, id);
  await update(admin, id, { taken_over_at: new Date().toISOString(), taken_over_by: userId, unread: 0 });
}

/** The assistant answers again from the next message on, and counts its messages from here. */
export async function handBack(admin: SupabaseClient, id: string): Promise<void> {
  const c = await must(admin, id);
  if (c.status === "stopped") throw new StaffError("They asked us to stop, so the assistant can't write to them.");
  await update(admin, id, { taken_over_at: null, taken_over_by: null, handed_back_at: new Date().toISOString(), unread: 0, status: c.booking_id ? "booked" : "active", status_reason: null });
}

export const markRead = async (admin: SupabaseClient, id: string): Promise<void> => {
  const { error } = await admin.from("assistant_conversations").update({ unread: 0 }).eq("id", id).neq("unread", 0);
  if (error) throw error;
};

async function must(admin: SupabaseClient, id: string): Promise<Conversation> {
  const c = await getConversation(admin, id);
  if (!c) throw new StaffError("That conversation is no longer there. Reload the page.");
  return c;
}

/** The owner's own words, on the same channel. Only while they have taken over, and never past a stop. */
export async function reply(admin: SupabaseClient, id: string, text: string): Promise<string> {
  const c = await must(admin, id);
  const body = text.trim();
  if (!body) throw new StaffError("Write a message first.");
  if (body.length > (c.channel === "text" ? 1500 : 5000)) throw new StaffError("That message is too long.");
  if (!c.taken_over_at) throw new StaffError("Press Take over first, so the assistant doesn't answer as well.");
  if (c.status === "stopped") throw new StaffError("They asked us to stop, so nothing more can be sent here.");
  if (c.channel === "web") {
    await addMessage(admin, c, "owner", body);
    return "Sent. They see it when the chat is open on their screen.";
  }
  const lead = await getLead(admin, c.lead_id);
  const why = lead ? await whyNot(admin, lead) : "The lead is gone";
  if (why || !lead) throw new StaffError(`Not sent. ${why}.`);
  if (c.channel === "text") {
    const settings = await getAssistantSettings(admin);
    const problem = (settings.text_on ? null : "Texts are switched off.") ?? (await textNotReady(admin, settings)) ?? (await whyNoText(admin, lead));
    if (problem) throw new StaffError(`Not sent. ${problem.replace(/\.$/, "")}.`);
    await addMessage(admin, c, "owner", body, { status: "queued" });
    return "On its way. Texts go out between 8 AM and 9 PM where they live.";
  }
  const sent = await sendMail(admin, c, lead, "owner", body, { name: "James Vance", subject: "Re: your message to VERUS", kind: "assistant_owner" });
  if (!sent) throw new StaffError("That didn't go through. Try again.");
  return "Sent.";
}

// ---------- figures ----------

export type SourceStats = { source: string; started: number; booked: number };

/** Chats somebody wrote in, and calls the assistant booked on any channel, by where the people came from. Counted on the owner's calendar days. */
export async function assistantStats(supabase: SupabaseClient, range: { from: string | null; to: string }, timeZone: string): Promise<SourceStats[]> {
  const start = (day: string, plus = 0) => {
    const [y, m, d] = day.split("-").map(Number);
    return (zonedToUtc(y, m, d + plus, 0, 0, timeZone) ?? new Date(Date.UTC(y, m - 1, d + plus))).toISOString();
  };
  const until = start(new Date(Date.parse(`${range.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10));
  const from = range.from ? start(range.from) : "2000-01-01T00:00:00.000Z";
  const { data, error } = await supabase.from("assistant_conversations").select("channel, source, first_inbound_at, booked_at, organization:organizations(is_demo)").or(`first_inbound_at.gte.${from},booked_at.gte.${from}`).limit(5000);
  if (error) throw error;
  return countBySource((data ?? []) as unknown as StatRow[], from, until);
}

export type StatRow = { channel: Channel; source: string; first_inbound_at: string | null; booked_at: string | null; organization?: { is_demo: boolean } | null };
export function countBySource(rows: StatRow[], from: string, until: string): SourceStats[] {
  const inside = (at: string | null) => at !== null && Date.parse(at) >= Date.parse(from) && Date.parse(at) < Date.parse(until);
  const out = new Map<string, SourceStats>();
  for (const r of rows) {
    if (r.organization?.is_demo) continue;
    const [started, booked] = [r.channel === "web" && inside(r.first_inbound_at), inside(r.booked_at)];
    if (!started && !booked) continue;
    const s = out.get(r.source) ?? { source: r.source, started: 0, booked: 0 };
    out.set(r.source, { ...s, started: s.started + Number(started), booked: s.booked + Number(booked) });
  }
  return [...out.values()].sort((a, b) => b.started - a.started || b.booked - a.booked || a.source.localeCompare(b.source));
}
