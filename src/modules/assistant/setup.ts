// Server-only. What is switched on right now.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Deps } from "./brain";
import { getModel } from "./model";
import { getAssistantSettings } from "./settings";

/** The settings, and the model when a key is saved. Without one the assistant is off on every channel. */
export async function getDeps(admin: SupabaseClient): Promise<Deps> {
  const [settings, ask] = await Promise.all([getAssistantSettings(admin), getModel(admin)]);
  return { settings, ask };
}
export const webOn = (d: Deps) => Boolean(d.ask) && d.settings.web_on;
export const emailOn = (d: Deps) => Boolean(d.ask) && d.settings.email_on;
