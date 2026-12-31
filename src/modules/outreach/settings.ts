import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutreachSettings } from "./types";

export async function getOutreachSettings(supabase: SupabaseClient): Promise<OutreachSettings> {
  const { data, error } = await supabase.from("outreach_settings").select("daily_start, weekly_step, daily_max, bounce_pause_percent, complaint_pause_percent, first_sent_on, next_send_at, last_run_at, last_run_note").eq("id", 1).single();
  if (error) throw error;
  return { ...data, bounce_pause_percent: Number(data.bounce_pause_percent), complaint_pause_percent: Number(data.complaint_pause_percent) } as OutreachSettings;
}

export type OutreachLimits = Pick<OutreachSettings, "daily_start" | "weekly_step" | "daily_max" | "bounce_pause_percent" | "complaint_pause_percent">;

/** Checks the settings form. Returns clean values, or a sentence the form can show as is. */
export function parseOutreachSettings(body: Record<string, unknown>): { ok: true; value: OutreachLimits } | { ok: false; error: string } {
  const number = (key: string) => (body[key] === "" || body[key] === null || body[key] === undefined ? NaN : Number(body[key]));
  const whole = (key: string, min: number, max: number) => {
    const n = number(key);
    return Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const percent = (key: string) => {
    const n = Math.round(number(key) * 100) / 100;
    return n > 0 && n <= 100 ? n : null;
  };
  const [start, step, max] = [whole("daily_start", 1, 500), whole("weekly_step", 0, 500), whole("daily_max", 1, 500)];
  if (start === null) return { ok: false, error: "The daily limit to start with must be a whole number from 1 to 500." };
  if (step === null) return { ok: false, error: "The weekly rise must be a whole number from 0 to 500." };
  if (max === null || max < start) return { ok: false, error: "The highest daily limit must be a whole number up to 500, and not below the one you start with." };
  const [bounce, complaint] = [percent("bounce_pause_percent"), percent("complaint_pause_percent")];
  if (bounce === null || complaint === null) return { ok: false, error: "The pause limits must be percentages above 0, up to 100." };
  return { ok: true, value: { daily_start: start, weekly_step: step, daily_max: max, bounce_pause_percent: bounce, complaint_pause_percent: complaint } };
}
