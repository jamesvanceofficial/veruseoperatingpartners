// Server-only. The assistant's job, started once per server process from
// src/instrumentation.ts. Every 20 seconds, so a first text goes out within a minute.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/modules/automation/leads";
import { createAdminClient } from "@/shared/supabase/admin";
import { finishCalls } from "@/modules/calls/job";
import { runFollowUps } from "@/modules/followups/runner";
import { checkApproval } from "./approval";
import type { Deps } from "./brain";
import { answerMail, readMailStates, sendPickUps } from "./emails";
import { readReplies } from "./inbound";
import { getDeps } from "./setup";
import { getConversation, getLead } from "./store";
import { answerText, sendQueuedTexts, startNewTexts } from "./texts";
import { answer } from "./web";

const FIRST_RUN_DELAY_MS = 25_000;
const INTERVAL_MS = 20_000;
const SLOW_EVERY = 6;
const SAY_AGAIN_MS = 60 * 60_000;
const flag = globalThis as unknown as { __verusAssistantStarted?: boolean };

/** Messages a restart left without an answer. */
export async function answerLeftovers(admin: SupabaseClient, deps: Deps, now = new Date()): Promise<void> {
  const { data, error } = await admin.from("assistant_conversations").select("id").in("status", ["active", "booked"]).is("taken_over_at", null).gte("last_message_at", new Date(now.getTime() - 60 * 60_000).toISOString()).lte("last_message_at", new Date(now.getTime() - 90_000).toISOString());
  if (error) throw error;
  for (const { id } of data ?? []) {
    if (!isUuid(id)) continue;
    const { data: last } = await admin.from("assistant_messages").select("sender").eq("conversation_id", id).neq("sender", "note").order("created_at", { ascending: false }).limit(1).maybeSingle();
    const c = last?.sender === "lead" ? await getConversation(admin, id) : null;
    if (!c) continue;
    const lead = await getLead(admin, c.lead_id);
    if (c.channel === "web") await answer(admin, deps, c);
    else if (c.channel === "text") await answerText(admin, deps, c);
    else if (lead) await answerMail(admin, deps, c, lead);
  }
}

export function startAssistantScheduler(): void {
  if (flag.__verusAssistantStarted) return;
  flag.__verusAssistantStarted = true;
  let [busy, count, checkedAt, saidAt] = [false, 0, 0, 0];
  const tick = async () => {
    if (busy) return;
    busy = true;
    const slow = count++ % SLOW_EVERY === 0;
    try {
      const admin = createAdminClient();
      const deps = await getDeps(admin);
      if (Date.now() - checkedAt > SAY_AGAIN_MS && !deps.settings.text_approved_at) {
        checkedAt = Date.now();
        await checkApproval(admin).catch((err) => console.error("[assistant] registration check failed:", err instanceof Error ? err.message : "unknown"));
      }
      const steps: [string, () => Promise<unknown>][] = [
        ["first texts", () => startNewTexts(admin, deps)],
        ["texts", () => sendQueuedTexts(admin, deps)],
        ...(slow
          ? ([
              ["pick-up emails", () => sendPickUps(admin, deps.settings.pickup_on)],
              ["replies", () => readReplies(admin, deps)],
              ["unanswered messages", () => answerLeftovers(admin, deps)],
              ["follow-ups", () => runFollowUps(admin, deps)],
              ["email states", () => readMailStates(admin)],
              ["call notes", () => finishCalls(admin, deps)],
            ] as [string, () => Promise<unknown>][])
          : []),
      ];
      // One part failing must not hold up the others.
      for (const [name, run] of steps) await run().catch((err) => console.error(`[assistant] ${name} failed:`, err instanceof Error ? err.message : JSON.stringify(err)));
      if (Date.now() - saidAt > SAY_AGAIN_MS) {
        saidAt = Date.now();
        console.log(`[assistant] job ok: ${deps.ask ? "model key set" : "no model key, chat off"}, texts ${deps.settings.text_on ? "on" : "off"}`);
      }
    } catch (err) {
      console.error("[assistant] run failed:", err instanceof Error ? err.message : JSON.stringify(err));
    } finally {
      busy = false;
    }
  };
  setTimeout(tick, FIRST_RUN_DELAY_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
