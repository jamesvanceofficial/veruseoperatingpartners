// Server-only. Settings > Integrations > Connections, and the saved outside
// MCP servers. A secret goes in and only its last four characters come out.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAccount } from "@/modules/marketingOps/meta/client";
import { readMetaKey } from "@/modules/marketingOps/secret";
import { getMarketingSettings } from "@/modules/marketingOps/settings";
import { isStripeConfigured, stripeGet } from "@/modules/stripe/client";
import { listModels, modelProblem, readModelKey } from "@/modules/assistant/model";
import { checkApproval } from "@/modules/assistant/approval";
import { readTwilio } from "@/modules/assistant/twilio";
import { testApollo } from "./apollo";
import { listOutsideTools } from "./mcpClient";
import { addressProblem, callOut, type Sender } from "./outbound";
import { last4, open, seal, withoutSecrets } from "./secretBox";

export type Kind = "resend" | "stripe" | "meta" | "apollo" | "anthropic" | "twilio" | "custom" | "mcp";
export type AuthType = "header" | "bearer" | "basic" | "none";
type ConnectionRow = { id: string; kind: Kind; name: string; base_url: string | null; auth_type: AuthType; header_name: string | null; username: string | null; secret_ciphertext: string | null; secret_last4: string | null; notes: string | null; last_ok_at: string | null; last_tested_at: string | null; last_error: string | null };
/** What the screen gets: never the ciphertext. */
export type ConnectionView = Omit<ConnectionRow, "secret_ciphertext"> & { hasSecret: boolean };

const SHOWN = "id, kind, name, base_url, auth_type, header_name, username, secret_last4, notes, last_ok_at, last_tested_at, last_error";

export const BUILT_IN = {
  resend: { name: "Resend", about: "Sends every COMPASS email, outreach included." },
  stripe: { name: "Stripe", about: "Subscriptions and payments. COMPASS only reads them." },
  meta: { name: "Meta", about: "Facebook ad figures. COMPASS only reads them." },
  apollo: { name: "Apollo", about: "Finds prospects for Marketing > Outreach." },
  anthropic: { name: "AI model", about: "Claude, by Anthropic. The assistant writes with it, and stays off without a key." },
  twilio: { name: "Twilio", about: "Sends and receives the assistant's texts." },
} as const;
export type BuiltIn = keyof typeof BUILT_IN;
export const isBuiltIn = (v: unknown): v is BuiltIn => typeof v === "string" && v in BUILT_IN;

export type BuiltInView = { kind: BuiltIn; name: string; about: string; connected: boolean; last4: string | null; lastOkAt: string | null; lastError: string | null };

const later = (...times: (string | null | undefined)[]) => times.filter((t): t is string => Boolean(t)).sort((a, b) => Date.parse(b) - Date.parse(a))[0] ?? null;

export async function listConnections(admin: SupabaseClient): Promise<{ builtIn: BuiltInView[]; custom: ConnectionView[]; mcp: ConnectionView[] }> {
  const [{ data, error }, marketing, stripeRun, metaRun, email, used67] = await Promise.all([
    admin.from("integration_connections").select(`${SHOWN}, secret_ciphertext`).order("created_at", { ascending: true }),
    getMarketingSettings(admin),
    admin.from("stripe_sync_runs").select("finished_at").eq("status", "success").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("meta_sync_runs").select("finished_at").eq("status", "success").order("started_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("automated_emails").select("sent_at").eq("status", "sent").order("sent_at", { ascending: false }).limit(1).maybeSingle(),
    admin.from("assistant_usage").select("created_at").order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (error) throw error;
  const rows = (data ?? []) as ConnectionRow[];
  const view = ({ secret_ciphertext, ...r }: ConnectionRow): ConnectionView => ({ ...r, hasSecret: Boolean(secret_ciphertext) });
  const row = (kind: Kind) => rows.find((r) => r.kind === kind);
  const connected: Record<BuiltIn, boolean> = { resend: Boolean(process.env.RESEND_API_KEY), stripe: isStripeConfigured(), meta: Boolean(marketing.meta_key_saved_at), apollo: Boolean(row("apollo")?.secret_ciphertext), anthropic: Boolean(process.env.ANTHROPIC_API_KEY || row("anthropic")?.secret_ciphertext), twilio: Boolean(row("twilio")?.secret_ciphertext) };
  const used: Record<BuiltIn, string | null | undefined> = { resend: email.data?.sent_at, stripe: stripeRun.data?.finished_at, meta: metaRun.data?.finished_at, apollo: null, anthropic: used67.data?.created_at, twilio: null };
  return {
    builtIn: (Object.keys(BUILT_IN) as BuiltIn[]).map((kind) => ({ kind, ...BUILT_IN[kind], connected: connected[kind], last4: row(kind)?.secret_last4 || null, lastOkAt: later(row(kind)?.last_ok_at, used[kind]), lastError: row(kind)?.last_error ?? null })),
    custom: rows.filter((r) => r.kind === "custom").map(view),
    mcp: rows.filter((r) => r.kind === "mcp").map(view),
  };
}

/** Updates the one row of a built-in connection, making it if needed. */
export async function saveBuiltIn(admin: SupabaseClient, kind: BuiltIn, change: Partial<Omit<ConnectionRow, "id" | "kind">>): Promise<void> {
  const { data, error } = await admin.from("integration_connections").update({ ...change, updated_at: new Date().toISOString() }).eq("kind", kind).select("id");
  if (error) throw error;
  if (data?.length) return;
  const { error: addError } = await admin.from("integration_connections").insert({ kind, name: BUILT_IN[kind].name, ...change });
  if (addError) throw addError;
}

export const saveApolloKey = (admin: SupabaseClient, key: string) => saveBuiltIn(admin, "apollo", { auth_type: "header", header_name: "x-api-key", base_url: "https://api.apollo.io", secret_ciphertext: seal("connection", key), secret_last4: last4(key), last_error: null, last_ok_at: null });
/** Stage 67. Read back by modules/assistant/model.ts. */
export const saveModelKey = (admin: SupabaseClient, key: string) => saveBuiltIn(admin, "anthropic", { auth_type: "header", header_name: "x-api-key", base_url: "https://api.anthropic.com", secret_ciphertext: seal("connection", key), secret_last4: last4(key), last_error: null, last_ok_at: null });
/** Account SID as the user name, the messaging service SID beside it. Read back by modules/assistant/twilio.ts. */
export const saveTwilio = (admin: SupabaseClient, a: { sid: string; token: string; service: string }) => saveBuiltIn(admin, "twilio", { auth_type: "basic", username: a.sid, header_name: a.service, base_url: "https://api.twilio.com", secret_ciphertext: seal("connection", a.token), secret_last4: last4(a.token), last_error: null, last_ok_at: null });
export async function readApolloKey(admin: SupabaseClient): Promise<string | null> {
  const { data, error } = await admin.from("integration_connections").select("secret_ciphertext").eq("kind", "apollo").maybeSingle();
  if (error) throw error;
  return data?.secret_ciphertext ? open("connection", data.secret_ciphertext as string) : null;
}

// ---------- ones the owner adds ----------

export type ConnectionInput = { name: string; base_url: string; auth_type: AuthType; header_name: string | null; username: string | null; secret: string | null; notes: string | null };

/** Checks the form. A blank secret keeps the one on file, so it is only needed the first time. */
export function readConnection(body: Record<string, unknown> | null, kind: "custom" | "mcp", hasSecret: boolean): ConnectionInput | string {
  const s = (key: string, max: number) => (typeof body?.[key] === "string" ? (body[key] as string).trim().slice(0, max) : "");
  const auth = kind === "mcp" ? (s("secret", 4000) || hasSecret ? "bearer" : "none") : (s("auth_type", 10) as AuthType);
  if (!s("name", 80)) return "Give it a name.";
  const problem = addressProblem(s("base_url", 1001));
  if (problem) return problem;
  if (!["header", "bearer", "basic", "none"].includes(auth) || (kind === "custom" && auth === "none")) return "Choose how it signs in.";
  const secret = s("secret", 4000);
  if (/[\r\n]/.test(secret) || (secret && !/^[\x20-\x7e]+$/.test(secret))) return "The secret has a character that can't be sent. Copy it again.";
  if (!secret && !hasSecret && auth !== "none") return "Enter the secret.";
  const header = s("header_name", 80);
  if (auth === "header" && (!/^[A-Za-z0-9-]+$/.test(header) || /^(host|content-length|connection|transfer-encoding|cookie)$/i.test(header))) return "Enter the name of the header the key goes in, for example x-api-key.";
  if (auth === "basic" && !s("username", 200)) return "Enter the user name.";
  return { name: s("name", 80), base_url: s("base_url", 1000), auth_type: auth, header_name: auth === "header" ? header : null, username: auth === "basic" ? s("username", 200) : null, secret: secret || null, notes: s("notes", 1000) || null };
}

export async function saveConnection(admin: SupabaseClient, kind: "custom" | "mcp", id: string | null, input: ConnectionInput): Promise<string> {
  const { secret, ...rest } = input;
  const row = { ...rest, ...(secret ? { secret_ciphertext: seal("connection", secret), secret_last4: last4(secret) } : {}), last_error: null, updated_at: new Date().toISOString() };
  const { data, error } = id ? await admin.from("integration_connections").update(row).eq("id", id).eq("kind", kind).select("id").maybeSingle() : await admin.from("integration_connections").insert({ kind, ...row }).select("id").single();
  if (error) throw error;
  if (!data) throw new Error("not found");
  return data.id as string;
}

export const authHeaders = (c: Pick<ConnectionRow, "auth_type" | "header_name" | "username">, secret: string | null): Record<string, string> =>
  !secret ? {} : c.auth_type === "header" ? { [c.header_name ?? "x-api-key"]: secret } : c.auth_type === "basic" ? { Authorization: `Basic ${Buffer.from(`${c.username ?? ""}:${secret}`).toString("base64")}` } : { Authorization: `Bearer ${secret}` };

export type TestResult = { ok: boolean; message: string; tools?: string[] };

/** One harmless read. Whatever goes wrong comes back as a sentence, with the secret cut out of it. */
async function attempt(secrets: (string | null)[], run: () => Promise<Omit<TestResult, "ok">>): Promise<TestResult> {
  try {
    return { ok: true, ...(await run()) };
  } catch (err) {
    return { ok: false, message: withoutSecrets(err instanceof Error ? err.message : "It didn't work.", secrets) };
  }
}

export async function testBuiltIn(admin: SupabaseClient, kind: BuiltIn, send: Sender = callOut): Promise<TestResult> {
  const result = await (async (): Promise<TestResult> => {
    if (kind === "resend") {
      const key = process.env.RESEND_API_KEY ?? null;
      return attempt([key], async () => {
        if (!key) throw new Error("No key is set on the server.");
        const res = await send("https://api.resend.com/domains", { method: "GET", headers: { Authorization: `Bearer ${key}` } });
        if (res.status !== 200) throw new Error(`Resend answered with ${res.status}.`);
        const domain = ((JSON.parse(res.body) as { data?: { name: string; status: string }[] }).data ?? []).find((d) => process.env.LEAD_NOTIFICATION_FROM?.includes(d.name));
        return { message: domain ? `Connected. ${domain.name} is ${domain.status}.` : "Connected." };
      });
    }
    if (kind === "stripe")
      return attempt([process.env.STRIPE_SECRET_KEY ?? null], async () => {
        await stripeGet("subscriptions", { limit: 1 });
        return { message: "Connected to Stripe." };
      });
    if (kind === "meta") {
      const key = await readMetaKey(admin).catch(() => null);
      return attempt([key], async () => {
        if (!key) throw new Error("No key is saved, or it can't be read any more. Paste it again.");
        const account = await getAccount(key, (await getMarketingSettings(admin)).meta_ad_account_id);
        return { message: `Connected to ${account.name} (${account.currency}).` };
      });
    }
    if (kind === "anthropic") {
      const key = await readModelKey(admin);
      return attempt([key], async () => {
        if (!key) throw new Error("No key is saved, or it can't be read any more. Paste it again.");
        const models = await listModels(key).catch((err) => {
          throw new Error(modelProblem(err));
        });
        return { message: `Connected. The key can use ${models.length} models.` };
      });
    }
    if (kind === "twilio") {
      const account = await readTwilio(admin);
      return attempt([account?.token ?? null], async () => {
        if (!account) throw new Error("The account details aren't saved, or can't be read any more. Enter them again.");
        const status = await checkApproval(admin);
        return { message: status === "VERIFIED" ? "Connected. Your registration is approved, so texts can be switched on in Settings > Assistant." : status === "NONE" ? "Connected. No campaign is registered for this messaging service yet." : `Connected. Your registration isn't approved yet. Twilio says: ${String(status).toLowerCase().replace("_", " ")}.` };
      });
    }
    const key = await readApolloKey(admin).catch(() => null);
    return attempt([key], async () => {
      if (!key) throw new Error("No key is saved, or it can't be read any more. Paste it again.");
      return { message: await testApollo(key, send) };
    });
  })();
  await saveBuiltIn(admin, kind, stamp(result));
  return result;
}

const stamp = (r: TestResult) => {
  const now = new Date().toISOString();
  return { last_tested_at: now, last_error: r.ok ? null : r.message, ...(r.ok ? { last_ok_at: now } : {}) };
};

/** Custom connection: one GET of its base address. MCP server: the list of its tools. */
export async function testConnection(admin: SupabaseClient, id: string, send: Sender = callOut): Promise<(TestResult & { name: string }) | null> {
  const { data, error } = await admin.from("integration_connections").select("*").eq("id", id).in("kind", ["custom", "mcp"]).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const c = data as ConnectionRow;
  let secret: string | null = null;
  const result = await attempt([], async () => {
    secret = c.secret_ciphertext ? open("connection", c.secret_ciphertext) : null;
    return { message: "" };
  }).then((opened) =>
    !opened.ok
      ? opened
      : attempt([secret, secret && c.username ? `${c.username}:${secret}` : null], async () => {
          if (c.kind === "mcp") {
            const tools = await listOutsideTools(c.base_url!, authHeaders(c, secret), send);
            return { message: tools.length ? `Connected. It has ${tools.length} ${tools.length === 1 ? "tool" : "tools"}.` : "Connected. It has no tools.", tools };
          }
          const res = await send(c.base_url!, { method: "GET", headers: authHeaders(c, secret) });
          if (res.status === 401 || res.status === 403) throw new Error(`It refused the sign-in (${res.status}).`);
          if (res.status >= 300 && res.status < 400) throw new Error("It sends visitors on to another address. Enter that one instead.");
          if (res.status < 200 || res.status > 299) throw new Error(`It answered with ${res.status}.`);
          return { message: `Connected. It answered with ${res.status}.` };
        })
  );
  const { error: saveError } = await admin.from("integration_connections").update(stamp(result)).eq("id", id);
  if (saveError) throw saveError;
  return { ...result, name: c.name };
}
