// Stage 67. Run by deploy.sh between the build and the restart: it waits while
// someone is answering the free assessment or chatting. A restart loses nothing
// (answers and messages are saved as they come in), but it can interrupt them.
import { pathToFileURL } from "node:url";
import { createClient } from "@supabase/supabase-js";

export const ACTIVE_MS = 3 * 60_000;
export const EVERY_MS = 30_000;
export const AT_MOST_MS = 10 * 60_000;

/** Counts only: no name, address or message is ever printed. */
export async function whoIsActive(db, now = new Date()) {
  const since = new Date(now.getTime() - ACTIVE_MS).toISOString();
  const read = async (query) => {
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data ?? [];
  };
  const [drafts, answers, chats] = await Promise.all([
    read(db.from("assessment_drafts").select("id").is("finished_at", null).gte("last_answer_at", since)),
    read(db.from("funnel_events").select("person_id").eq("step", "question_answered").gte("occurred_at", since)),
    read(db.from("assistant_messages").select("conversation_id").eq("sender", "lead").gte("created_at", since)),
  ]);
  return { assessments: Math.max(drafts.length, new Set(answers.map((a) => a.person_id)).size), chats: new Set(chats.map((m) => m.conversation_id)).size };
}

export const describe = (a) => [a.assessments && `${a.assessments} on the free assessment`, a.chats && `${a.chats} in a chat or text conversation`].filter(Boolean).join(", ") || "nobody";

/** Waits for a quiet moment, at most ten minutes. Never stops a deploy: if it can't look, it says so and goes on. */
export async function waitForQuiet(look, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), say = console.log, every = EVERY_MS, atMost = AT_MOST_MS } = {}) {
  for (let waited = 0; ; waited += every) {
    let active;
    try {
      active = await look();
    } catch (err) {
      say(`[deploy guard] Couldn't check who is active (${err instanceof Error ? err.message : "unknown problem"}). Going on.`);
      return { quiet: false, waited, active: null };
    }
    if (!active.assessments && !active.chats) {
      say(`[deploy guard] Nobody is active${waited ? ` after waiting ${waited / 1000} seconds` : ""}. Going on.`);
      return { quiet: true, waited, active };
    }
    if (waited >= atMost) {
      say(`[deploy guard] Waited ${waited / 60_000} minutes. Still active: ${describe(active)}. Going on; their answers and messages are saved.`);
      return { quiet: false, waited, active };
    }
    say(`[deploy guard] Active in the last 3 minutes: ${describe(active)}. Checking again in ${every / 1000} seconds.`);
    await sleep(every);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  await waitForQuiet(() => {
    if (!url || !key) throw new Error("the database settings are missing");
    return whoIsActive(createClient(url, key, { auth: { persistSession: false } }));
  });
}
