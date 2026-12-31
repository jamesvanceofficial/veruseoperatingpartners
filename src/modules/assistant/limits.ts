// Server-only. The daily caps, and one-at-a-time work on a conversation.
import type { SupabaseClient } from "@supabase/supabase-js";
import { ownerToday, ownerZone } from "@/shared/ownerTime";
import { dayBounds } from "@/shared/dayBounds";
import { costOf } from "./model";
import { tellOwner } from "./store";
import type { AssistantSettings } from "./types";

export type Today = { cost: number; messages: number };

export async function spentToday(admin: SupabaseClient, now = new Date()): Promise<Today> {
  const { from } = dayBounds(ownerToday(now), ownerZone());
  const [usage, messages] = await Promise.all([admin.from("assistant_usage").select("cost").gte("created_at", from).limit(10_000), admin.from("assistant_messages").select("id", { count: "exact", head: true }).eq("sender", "assistant").gte("created_at", from)]);
  if (usage.error) throw usage.error;
  if (messages.error) throw messages.error;
  return { cost: (usage.data ?? []).reduce((n, u) => n + Number(u.cost), 0), messages: messages.count ?? 0 };
}

/** True once a day's cost or message limit is reached. The owner hears about it once that day. */
export async function capReached(admin: SupabaseClient, s: Pick<AssistantSettings, "daily_cost_cap" | "daily_message_cap">, now = new Date()): Promise<boolean> {
  const today = await spentToday(admin, now);
  const [cost, messages] = [today.cost >= s.daily_cost_cap, today.messages >= s.daily_message_cap];
  if (!cost && !messages) return false;
  await once(`cap:${ownerToday(now)}`, () => tellOwner(admin, `assistant-cap-${ownerToday(now)}`, "The assistant reached its daily limit", [`${cost ? `It has used its daily cost limit of $${s.daily_cost_cap.toFixed(2)}` : `It has sent its daily limit of ${s.daily_message_cap} messages`}. It stays quiet until midnight. You can raise the limit in Settings > Assistant.`], null));
  return true;
}

export async function recordUse(admin: SupabaseClient, conversationId: string, model: string, u: Parameters<typeof costOf>[1]): Promise<void> {
  const { error } = await admin.from("assistant_usage").insert({ conversation_id: conversationId, model, input_tokens: u.input_tokens, output_tokens: u.output_tokens, cache_write_tokens: u.cache_creation_input_tokens ?? 0, cache_read_tokens: u.cache_read_input_tokens ?? 0, cost: costOf(model, u) });
  if (error) throw error;
}

const said = new Set<string>();
/** Once per server run; the email's own key covers a restart. */
async function once(key: string, run: () => Promise<void>): Promise<void> {
  if (said.has(key)) return;
  said.add(key);
  await run();
}

/** A channel that stopped working: one email per channel and day. */
export async function channelError(admin: SupabaseClient, channel: string, message: string): Promise<void> {
  console.error(`[assistant] ${channel}: ${message}`);
  const key = `assistant-error-${channel}-${ownerToday()}`;
  await once(key, () => tellOwner(admin, key, `The assistant has a problem: ${channel}`, [message, "It will keep trying. You get this email once a day at most."], null));
}

const queues = new Map<string, Promise<unknown>>();
/** Two messages sent at once are answered one after the other. */
export async function inTurn<T>(id: string, work: () => Promise<T>): Promise<T> {
  const mine = (queues.get(id) ?? Promise.resolve()).catch(() => {}).then(work);
  queues.set(id, mine);
  try {
    return await mine;
  } finally {
    if (queues.get(id) === mine) queues.delete(id);
  }
}
