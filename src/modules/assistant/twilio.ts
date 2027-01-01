// Server-only. Texts through Twilio's Messages API. The account details are
// typed in Settings > Integrations; nothing here decides who gets a text (texts.ts does).
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { open } from "@/modules/integrations/secretBox";

export type TwilioAccount = { sid: string; token: string; service: string };
export type Fetch = typeof fetch;

export async function readTwilio(admin: SupabaseClient): Promise<TwilioAccount | null> {
  const { data, error } = await admin.from("integration_connections").select("username, secret_ciphertext, header_name").eq("kind", "twilio").maybeSingle();
  if (error) throw error;
  if (!data?.secret_ciphertext || !data.username || !data.header_name) return null;
  try {
    return { sid: data.username as string, token: open("connection", data.secret_ciphertext as string), service: data.header_name as string };
  } catch {
    return null;
  }
}

export const twilioProblem = (sid: string, token: string, service: string): string | null =>
  !/^AC[0-9a-f]{32}$/i.test(sid) ? "The account SID starts with AC and has 34 characters. Copy it from the Twilio console." : !/^[0-9a-f]{32}$/i.test(token) ? "The auth token has 32 characters. Copy it from the Twilio console." : !/^MG[0-9a-f]{32}$/i.test(service) ? "The messaging service SID starts with MG and has 34 characters." : null;

async function call(a: TwilioAccount, url: string, form?: Record<string, string>, send: Fetch = fetch): Promise<Record<string, unknown>> {
  const res = await send(url, {
    method: form ? "POST" : "GET",
    headers: { Authorization: `Basic ${Buffer.from(`${a.sid}:${a.token}`).toString("base64")}`, ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(form ? { body: new URLSearchParams(form).toString() } : {}),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new TwilioError(String(body.message ?? `Twilio answered with ${res.status}`).slice(0, 300), Number(body.code) || null);
  return body;
}

export class TwilioError extends Error {
  readonly code: number | null;
  constructor(message: string, code: number | null) {
    super(message);
    this.code = code;
  }
}
/** The number told the phone company to stop. */
export const OPTED_OUT = 21610;

const BASE = () => process.env.TWILIO_API_BASE ?? "https://api.twilio.com";
const MESSAGING = () => process.env.TWILIO_API_BASE ?? "https://messaging.twilio.com";

export async function sendText(a: TwilioAccount, to: string, body: string, callback: string, send?: Fetch): Promise<string> {
  const answer = await call(a, `${BASE()}/2010-04-01/Accounts/${a.sid}/Messages.json`, { To: to, MessagingServiceSid: a.service, Body: body, StatusCallback: callback }, send);
  return String(answer.sid);
}

/** Rings `to`, then asks `url` what to do. `callback` hears how it ended. */
export async function startVoiceCall(a: TwilioAccount, c: { to: string; from: string; url: string; callback: string }, send?: Fetch): Promise<string> {
  const answer = await call(a, `${BASE()}/2010-04-01/Accounts/${a.sid}/Calls.json`, { To: c.to, From: c.from, Url: c.url, StatusCallback: c.callback, Timeout: "25" }, send);
  return String(answer.sid);
}

/** A recording, straight from Twilio with the account's own sign-in. Its address never leaves the server. */
export const fetchRecording = (a: TwilioAccount, sid: string, range: string | null, send: Fetch = fetch): Promise<Response> =>
  send(`${BASE()}/2010-04-01/Accounts/${a.sid}/Recordings/${sid}.mp3`, { headers: { Authorization: `Basic ${Buffer.from(`${a.sid}:${a.token}`).toString("base64")}`, ...(range ? { Range: range } : {}) }, signal: AbortSignal.timeout(60_000) });

/** Whether the phone companies approved the campaign behind this messaging service. */
export async function campaignStatus(a: TwilioAccount, send?: Fetch): Promise<{ approved: boolean; status: string }> {
  const answer = await call(a, `${MESSAGING()}/v1/Services/${a.service}/Compliance/Usa2p`, undefined, send);
  const all = ((answer.compliance as { campaign_status?: string }[]) ?? []).map((c) => c.campaign_status ?? "unknown");
  return { approved: all.includes("VERIFIED"), status: all.includes("VERIFIED") ? "VERIFIED" : (all[0] ?? "NONE") };
}

/** Twilio signs the full address and every field it sends with the account's auth token. */
export const signatureOf = (token: string, url: string, params: Record<string, string>): string =>
  createHmac("sha1", token).update(url + Object.keys(params).sort().map((k) => k + params[k]).join("")).digest("base64");

export function isFromTwilio(token: string, url: string, params: Record<string, string>, signature: string | null): boolean {
  if (!signature) return false;
  const [a, b] = [Buffer.from(signatureOf(token, url, params)), Buffer.from(signature)];
  return a.length === b.length && timingSafeEqual(a, b);
}
