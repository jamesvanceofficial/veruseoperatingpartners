// Server-only. Webhooks in: one address, one secret, one purpose. Every call
// is checked, limited, done once, and written down.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage, type Paged } from "@/shared/paging";
import { readFields, type FieldMapping, type Purpose } from "./mapping";
import { perMinute } from "./limit";
import { addLead, addNote, addProspect, findCompany, RecordError } from "./records";
import { open, sameSecret, sha256 } from "./secretBox";
import { isSignedBy } from "./signing";

export type InboundWebhook = { id: string; name: string; address_token: string; purpose: Purpose; secret_ciphertext: string; secret_last4: string; mapping: FieldMapping; active: boolean; last_used_at: string | null; created_at: string };
export type InboundAnswer = { status: number; body: Record<string, unknown> };

export const MAX_INBOUND_BYTES = 64 * 1024;
const PER_MINUTE = 60;
const STUCK_MS = 5 * 60_000;

/** Signed the standard way, or the secret itself in a header, for systems that can't sign. Never in the address. */
function isGenuine(secret: string, headers: Headers, body: string, now: number): boolean {
  if (headers.get("webhook-signature")) return isSignedBy(secret, headers, body, now);
  const given = headers.get("x-webhook-secret") ?? headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  return Boolean(given) && sameSecret(given!.trim(), secret);
}

/** JSON, or an ordinary web form. */
function parseBody(body: string, contentType: string): unknown {
  if (contentType.includes("application/x-www-form-urlencoded")) return Object.fromEntries(new URLSearchParams(body));
  try {
    const parsed: unknown = JSON.parse(body);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export async function receive(admin: SupabaseClient, token: string, headers: Headers, body: string, now = Date.now()): Promise<InboundAnswer> {
  const { data, error } = await admin.from("inbound_webhooks").select("*").eq("address_token", token).maybeSingle();
  if (error) throw error;
  const hook = data as InboundWebhook | null;
  if (!hook?.active) return { status: 404, body: { error: "Not found." } };

  const log = async (row: Record<string, unknown>) => {
    const { error: logError } = await admin.from("inbound_calls").insert({ webhook_id: hook.id, ...row });
    if (logError) throw logError;
  };
  const limit = perMinute(`inbound:${hook.id}`, PER_MINUTE, now);
  if (limit) {
    // Written down once per burst, or the limit itself would fill the log.
    if (limit === "just now") await log({ result: "refused", response_code: 429, message: "Too many calls in one minute." });
    return { status: 429, body: { error: "Too many calls. Try again in a minute." } };
  }
  if (!isGenuine(open("webhook-in", hook.secret_ciphertext), headers, body, now)) {
    await log({ result: "refused", response_code: 401, message: "The signature or secret was missing or wrong." });
    return { status: 401, body: { error: "The signature or secret is missing or wrong." } };
  }
  const payload = parseBody(body, headers.get("content-type") ?? "");
  if (!payload) {
    await log({ result: "failed", response_code: 400, message: "It wasn't JSON or a web form." });
    return { status: 400, body: { error: "Send JSON or a web form." } };
  }

  // Their own ID for this call if they send one; otherwise the same content on the same day is the same call.
  const theirs = headers.get("webhook-id") ?? headers.get("idempotency-key");
  const key = theirs ? `id:${sha256(theirs)}` : `body:${new Date(now).toISOString().slice(0, 10)}:${sha256(body)}`;
  // A call the server never finished gives its place back.
  await admin.from("inbound_calls").update({ result: "failed", dedupe_key: null, message: "The server stopped before it was done." }).eq("webhook_id", hook.id).eq("dedupe_key", key).eq("result", "working").lte("received_at", new Date(now - STUCK_MS).toISOString());
  const { data: call, error: claimError } = await admin.from("inbound_calls").insert({ webhook_id: hook.id, result: "working", response_code: 202, dedupe_key: key, payload }).select("id").single();
  if (claimError?.code === "23505") {
    await log({ result: "duplicate", response_code: 200, message: "The same call came before. Nothing was added." });
    return { status: 200, body: { ok: true, duplicate: true } };
  }
  if (claimError) throw claimError;

  const finish = async (row: Record<string, unknown>) => {
    const { error: saveError } = await admin.from("inbound_calls").update(row).eq("id", call.id);
    if (saveError) throw saveError;
  };
  try {
    const { record, message, answer } = await act(admin, hook, payload);
    await finish({ result: "accepted", response_code: 200, message, record });
    await admin.from("inbound_webhooks").update({ last_used_at: new Date(now).toISOString() }).eq("id", hook.id);
    return { status: 200, body: { ok: true, ...answer } };
  } catch (err) {
    const known = err instanceof RecordError;
    if (!known) console.error(`[integrations] inbound webhook ${hook.id} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    const status = known ? err.status : 500;
    const message = known ? err.message : "Something went wrong in COMPASS. Send it again later.";
    // The place is given back, so the same call can be sent again once it is fixed.
    await finish({ result: "failed", response_code: status, message, dedupe_key: null });
    return { status, body: { error: message } };
  }
}

async function act(admin: SupabaseClient, hook: InboundWebhook, payload: unknown): Promise<{ record: string; message: string; answer: Record<string, unknown> }> {
  const fields = readFields(payload, hook.mapping, hook.purpose);
  if (!fields.ok) throw new RecordError(fields.error);
  const f = fields.value;
  if (hook.purpose === "create_lead") {
    const lead = await addLead(admin, f, { origin: "webhook", source: hook.name, quiet: false });
    return { record: `/organizations/${lead.orgId}`, message: lead.existing ? "Added to a lead that was already here." : lead.needsReview ? "Lead created. It needs your review." : lead.qualified ? "Lead created." : "Lead created and disqualified by their role.", answer: { lead_id: lead.id, existing: lead.existing } };
  }
  if (hook.purpose === "create_prospect") {
    const { id } = await addProspect(admin, f, { source: "webhook", listName: hook.name });
    return { record: `/marketing/outreach/prospects/${id}`, message: "Prospect created.", answer: { prospect_id: id } };
  }
  const orgId = await findCompany(admin, f);
  const { id } = await addNote(admin, orgId, f.note, f.subject ?? `From ${hook.name}`);
  return { record: `/organizations/${orgId}`, message: "Note added.", answer: { note_id: id, company_id: orgId } };
}

export type InboundCall = { id: string; webhook_id: string; received_at: string; result: string; response_code: number; message: string | null; record: string | null };
export const listCalls = (admin: SupabaseClient, page: number): Promise<Paged<InboundCall>> =>
  readPage<InboundCall>(() => admin.from("inbound_calls").select("id, webhook_id, received_at, result, response_code, message, record", { count: "exact" }).order("received_at", { ascending: false }).order("id"), page);
/** The last thing each address was sent, to choose fields from. */
export async function lastPayload(admin: SupabaseClient, webhookId: string): Promise<unknown> {
  const { data, error } = await admin.from("inbound_calls").select("payload").eq("webhook_id", webhookId).not("payload", "is", null).order("received_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data?.payload ?? null;
}
