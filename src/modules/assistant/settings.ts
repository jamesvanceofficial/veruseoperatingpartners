import type { SupabaseClient } from "@supabase/supabase-js";
import type { AssistantSettings } from "./types";

const COLUMNS = "name, model, web_on, email_on, text_on, text_on_at, text_approved_at, web_opening, email_opening, text_opening, followup_days, max_followups, pickup_on, handoff_after, handoff_words, daily_cost_cap, daily_message_cap, reply_address, reply_address_ok_at, replies_checked_at";

export async function getAssistantSettings(supabase: SupabaseClient): Promise<AssistantSettings> {
  const { data, error } = await supabase.from("assistant_settings").select(COLUMNS).eq("id", 1).single();
  if (error) throw error;
  const row = data as unknown as AssistantSettings;
  return { ...row, daily_cost_cap: Number(row.daily_cost_cap) };
}

export type AssistantForm = Pick<AssistantSettings, "name" | "model" | "web_on" | "email_on" | "text_on" | "web_opening" | "email_opening" | "text_opening" | "followup_days" | "max_followups" | "pickup_on" | "handoff_after" | "handoff_words" | "daily_cost_cap" | "daily_message_cap" | "reply_address">;

/** Checks the whole settings form. `textReady` says whether texting may be on. Returns clean values, or a sentence to show as is. */
export function parseAssistantSettings(body: Record<string, unknown>, textReady: string | null): { ok: true; value: AssistantForm } | { ok: false; error: string } {
  const fail = (error: string) => ({ ok: false as const, error });
  const line = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).replace(/\s+/g, " ").trim().slice(0, max + 1) : "");
  const whole = (key: string, min: number, max: number) => {
    const n = body[key] === "" || body[key] === null || body[key] === undefined ? NaN : Number(body[key]);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const name = line("name", 40);
  if (!name || name.length > 40 || !/^[\p{L}\p{N} .'’-]+$/u.test(name)) return fail("Give the assistant a name of up to 40 letters.");
  if (/^james\b/i.test(name)) return fail("The assistant can't be called James. It never claims to be you.");
  const model = line("model", 80);
  if (!/^[a-z0-9.-]{3,80}$/.test(model)) return fail("Choose a model.");
  const openings = { web_opening: line("web_opening", 300), email_opening: line("email_opening", 300), text_opening: line("text_opening", 300) };
  for (const [key, what] of [["web_opening", "website chat"], ["email_opening", "email"], ["text_opening", "text"]] as const) {
    if (!openings[key] || openings[key].length > 300) return fail(`The opening line for ${what} must be 1 to 300 characters.`);
    if (!openings[key].includes("{name}")) return fail(`Keep {name} in the opening line for ${what}, so people know who is writing.`);
    if (/[$€£]\s?\d/.test(openings[key])) return fail("Leave prices out of the opening lines.");
  }
  if (!openings.text_opening.includes("VERUS")) return fail("The text opening line must name VERUS Operating Partners. The phone companies require it.");
  const days = (Array.isArray(body.followup_days) ? body.followup_days : String(body.followup_days ?? "").split(/[,\s]+/).filter(Boolean)).map(Number);
  if (!days.length || days.length > 10 || days.some((d, i) => !Number.isInteger(d) || d < 1 || d > 60 || (i > 0 && d <= days[i - 1]))) return fail("Follow-up days must be whole numbers from 1 to 60, each later than the one before. For example: 2, 5, 9.");
  const [max, after, messages] = [whole("max_followups", 0, 10), whole("handoff_after", 3, 50), whole("daily_message_cap", 1, 5000)];
  if (max === null) return fail("The most follow-ups must be a whole number from 0 to 10.");
  if (after === null) return fail("Hand over after must be a whole number from 3 to 50.");
  if (messages === null) return fail("The daily message limit must be a whole number from 1 to 5,000.");
  const cost = Math.round(Number(body.daily_cost_cap) * 100) / 100;
  if (!(cost > 0 && cost <= 500)) return fail("The daily cost limit must be more than 0 and at most 500 dollars.");
  const reply = line("reply_address", 200).toLowerCase();
  if (reply && !/^[^\s@<>"]+@[^\s@<>"]+\.[a-z]{2,}$/.test(reply)) return fail("The reply address must be a full email address, or empty.");
  if (reply && /@verusoperatingpartners\.com$/.test(reply)) return fail("Mail to that address goes to your own inbox, so COMPASS can't read it. Use the receiving address Resend gives you.");
  if (body.text_on === true && textReady) return fail(textReady);
  return { ok: true, value: { name, model, web_on: body.web_on === true, email_on: body.email_on === true, text_on: body.text_on === true, ...openings, followup_days: days, max_followups: max, pickup_on: body.pickup_on === true, handoff_after: after, handoff_words: line("handoff_words", 500), daily_cost_cap: cost, daily_message_cap: messages, reply_address: reply || null } };
}

/** Saves the form. Turning texts on starts with the forms sent from now on; a new reply address has to prove itself first. */
export async function saveAssistantSettings(admin: SupabaseClient, value: AssistantForm, before: AssistantSettings, now = new Date()): Promise<void> {
  const { error } = await admin
    .from("assistant_settings")
    .update({
      ...value,
      ...(value.text_on && !before.text_on ? { text_on_at: now.toISOString() } : {}),
      ...(value.reply_address !== before.reply_address ? { reply_address_ok_at: null, replies_checked_at: now.toISOString() } : {}),
      updated_at: now.toISOString(),
    })
    .eq("id", 1);
  if (error) throw error;
}
