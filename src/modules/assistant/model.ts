// Server-only. The one place that talks to the AI model: Claude, through
// Anthropic's own library. The key is typed in Settings > Integrations, or set
// on the server as ANTHROPIC_API_KEY.
import Anthropic from "@anthropic-ai/sdk";
import type { SupabaseClient } from "@supabase/supabase-js";
import { open } from "@/modules/integrations/secretBox";

export type ModelRequest = { model: string; system: Anthropic.TextBlockParam[]; tools: Anthropic.Tool[]; messages: Anthropic.MessageParam[] };
export type ModelAnswer = Pick<Anthropic.Message, "content" | "stop_reason" | "usage">;
/** Tests hand in their own. */
export type AskModel = (request: ModelRequest) => Promise<ModelAnswer>;

const MAX_TOKENS = 4000;

export async function readModelKey(admin: SupabaseClient): Promise<string | null> {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  const { data, error } = await admin.from("integration_connections").select("secret_ciphertext").eq("kind", "anthropic").maybeSingle();
  if (error) throw error;
  try {
    return data?.secret_ciphertext ? open("connection", data.secret_ciphertext as string) : null;
  } catch {
    // The server's secret changed since it was saved: the owner has to paste it again.
    return null;
  }
}

const client = (apiKey: string) => new Anthropic({ apiKey, maxRetries: 2, timeout: 45_000 });

export async function getModel(admin: SupabaseClient): Promise<AskModel | null> {
  const key = await readModelKey(admin);
  if (!key) return null;
  const anthropic = client(key);
  return ({ model, system, tools, messages }) => anthropic.messages.create({ model, max_tokens: MAX_TOKENS, system, tools, messages, output_config: { effort: "low" } });
}

/** The models this key may use, newest first. Also the harmless read behind "Test". */
export async function listModels(key: string): Promise<{ id: string; name: string }[]> {
  const page = await client(key).models.list({ limit: 100 });
  return page.data.filter((m) => m.lifecycle === "active").map((m) => ({ id: m.id, name: m.display_name }));
}

/** What went wrong, in words the owner can act on. Never the key. */
export function modelProblem(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return "The AI model key was refused. Save a new one in Settings > Integrations.";
  if (err instanceof Anthropic.PermissionDeniedError) return "The AI model key isn't allowed to use this model.";
  if (err instanceof Anthropic.NotFoundError) return "The AI model set in Settings > Assistant doesn't exist. Choose another.";
  if (err instanceof Anthropic.RateLimitError) return "The AI model account reached its limit.";
  if (err instanceof Anthropic.APIConnectionError) return "The AI model couldn't be reached.";
  if (err instanceof Anthropic.APIError) return `The AI model answered with an error${err.status ? ` (${err.status})` : ""}. Check the account's credit.`;
  return "The AI model didn't answer.";
}

/** Dollars per million tokens in and out, and the share a cached read costs. From Anthropic's price list, December 2026. */
const PRICES: [prefix: string, input: number, output: number, read: number][] = [
  ["claude-opus-5", 4, 20, 0.05],
  ["claude-sonnet-5", 2, 10, 0.05],
  ["claude-haiku-5", 0.1, 0.5, 0.1],
  ["claude-fable-5", 8, 40, 0.025],
];
/** One we don't know counts as the dearest, so the daily cap errs on the safe side. */
export function costOf(model: string, u: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }): number {
  const [, input, output, read] = PRICES.find(([p]) => model.startsWith(p)) ?? ["", 10, 50, 0.1];
  return (u.input_tokens * input + (u.cache_creation_input_tokens ?? 0) * input * 1.25 + (u.cache_read_input_tokens ?? 0) * input * read + u.output_tokens * output) / 1_000_000;
}
