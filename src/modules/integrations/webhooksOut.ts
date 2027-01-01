// Server-only. Sends what the database queued (webhook_deliveries) to the
// destinations that asked for it: signed, retried with growing waits, logged,
// and switched off when a destination keeps failing.
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage, type Paged } from "@/shared/paging";
import { notifyOwner } from "@/modules/automation/email";
import { renderEmail } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { eventLabel, RETRY_MINUTES, SWITCH_OFF_AFTER } from "./events";
import { callOut, type Sender } from "./outbound";
import { open, withoutSecrets } from "./secretBox";
import { signedHeaders } from "./signing";

export type Endpoint = { id: string; name: string; url: string; events: string[]; secret_ciphertext: string; secret_last4: string; active: boolean; failures_in_row: number; off_reason: string | null; last_ok_at: string | null; created_at: string };
export type Delivery = { id: string; endpoint_id: string; event_key: string; event: string; data: Record<string, unknown>; status: "queued" | "sending" | "delivered" | "failed"; attempts: number; next_attempt_at: string; attempted_at: string | null; response_code: number | null; error: string | null; created_at: string };

const STUCK_MS = 5 * 60_000;
const iso = (t: number) => new Date(t).toISOString();

/** Sends one delivery once and records what came back. Returns true when the destination accepted it. */
export async function sendDelivery(admin: SupabaseClient, d: Delivery, endpoint: Endpoint, send: Sender, now: number): Promise<boolean> {
  // Claim it. Matching on the attempt count means two runs can't both win.
  const { data: claimed, error: claimError } = await admin.from("webhook_deliveries").update({ status: "sending", attempts: d.attempts + 1, attempted_at: iso(now) }).eq("id", d.id).eq("status", d.status).eq("attempts", d.attempts).select("id");
  if (claimError) throw claimError;
  if (!claimed?.length) return false;

  const body = JSON.stringify({ id: d.id, type: d.event, created_at: d.created_at, data: d.data });
  let code: number | null = null;
  let problem: string | null = null;
  try {
    const secret = open("webhook-out", endpoint.secret_ciphertext);
    // The id stays the same on every retry, so the other side can drop a repeat.
    const res = await send(endpoint.url, { method: "POST", headers: { "Content-Type": "application/json", ...signedHeaders(secret, d.id, body, now) }, body });
    code = res.status;
    if (code < 200 || code > 299) problem = `It answered with ${code}.`;
  } catch (err) {
    problem = withoutSecrets(err instanceof Error ? err.message : String(err), []);
  }

  if (!problem) {
    await save(admin.from("webhook_deliveries").update({ status: "delivered", response_code: code, error: null, delivered_at: iso(now) }).eq("id", d.id));
    await save(admin.from("webhook_endpoints").update({ failures_in_row: 0, last_ok_at: iso(now) }).eq("id", endpoint.id));
    endpoint.failures_in_row = 0;
    return true;
  }
  const wait = d.event === "test" ? undefined : RETRY_MINUTES[d.attempts];
  await save(admin.from("webhook_deliveries").update({ status: wait === undefined ? "failed" : "queued", response_code: code, error: problem, ...(wait === undefined ? {} : { next_attempt_at: iso(now + wait * 60_000) }) }).eq("id", d.id));
  if (d.event !== "test") await countFailure(admin, endpoint, problem);
  return false;
}

async function save(query: PromiseLike<{ error: { message: string } | null }>): Promise<void> {
  const { error } = await query;
  if (error) throw error;
}

async function countFailure(admin: SupabaseClient, endpoint: Endpoint, problem: string): Promise<void> {
  endpoint.failures_in_row += 1;
  const off = endpoint.failures_in_row >= SWITCH_OFF_AFTER;
  const { data, error } = await admin
    .from("webhook_endpoints")
    .update({ failures_in_row: endpoint.failures_in_row, ...(off ? { active: false, off_reason: `Switched off after ${SWITCH_OFF_AFTER} failed tries in a row. The last one: ${problem}` } : {}) })
    .eq("id", endpoint.id)
    .eq("active", true)
    .select("id");
  if (error) throw error;
  if (!off || !data?.length) return;
  endpoint.active = false;
  await save(admin.from("webhook_deliveries").update({ status: "failed", error: "Not sent: the destination was switched off." }).eq("endpoint_id", endpoint.id).eq("status", "queued"));
  const subject = `Webhook switched off: ${endpoint.name}`;
  const { html, text } = renderEmail({ subject, body: [`COMPASS stopped sending to "${endpoint.name}". It failed ${SWITCH_OFF_AFTER} times in a row.`], facts: [["Address", new URL(endpoint.url).host], ["Last problem", problem]], button: { label: "Open Integrations", url: `${SITE_URL}/settings/integrations?tab=webhooks-out` }, after: ["Once the other side is fixed, switch it on again there. What it missed while it was off isn't sent."] }, null);
  const failure = await notifyOwner(admin, `webhook-off-${endpoint.id}-${Date.now()}`, { subject, html, text });
  if (failure) console.error(`[integrations] switch-off notice not sent: ${failure}`);
}

/** Everything due, oldest first. */
export async function runDeliveries(admin: SupabaseClient, send: Sender = callOut, now = Date.now()): Promise<{ sent: number; failed: number }> {
  const out = { sent: 0, failed: 0 };
  // A server that stopped mid-send left it "sending": it counts as a try and goes again.
  await save(admin.from("webhook_deliveries").update({ status: "queued" }).eq("status", "sending").lte("attempted_at", iso(now - STUCK_MS)));
  const { data, error } = await admin.from("webhook_deliveries").select("*").eq("status", "queued").lte("next_attempt_at", iso(now)).order("created_at", { ascending: true });
  if (error) throw error;
  if (!data?.length) return out;
  const { data: endpoints, error: endpointError } = await admin.from("webhook_endpoints").select("*").in("id", [...new Set(data.map((d) => d.endpoint_id as string))]);
  if (endpointError) throw endpointError;
  const byId = new Map(((endpoints ?? []) as Endpoint[]).map((e) => [e.id, e]));
  for (const d of data as Delivery[]) {
    const endpoint = byId.get(d.endpoint_id);
    if (!endpoint?.active) {
      await save(admin.from("webhook_deliveries").update({ status: "failed", error: "Not sent: the destination was switched off." }).eq("id", d.id).eq("status", "queued"));
      continue;
    }
    out[(await sendDelivery(admin, d, endpoint, send, now)) ? "sent" : "failed"]++;
  }
  return out;
}

/** "Send test event": one try, right now, whatever events the destination asked for. */
export async function sendTestEvent(admin: SupabaseClient, endpointId: string, send: Sender = callOut): Promise<{ ok: boolean; message: string }> {
  const { data: endpoint, error } = await admin.from("webhook_endpoints").select("*").eq("id", endpointId).maybeSingle();
  if (error) throw error;
  if (!endpoint) return { ok: false, message: "That destination is no longer there. Reload the page." };
  const { data: row, error: insertError } = await admin.from("webhook_deliveries").insert({ endpoint_id: endpointId, event_key: `test:${randomUUID()}`, event: "test", data: { message: "A test from VERUS COMPASS." }, status: "queued", attempts: 0 }).select("*").single();
  if (insertError) throw insertError;
  const ok = await sendDelivery(admin, row as Delivery, endpoint as Endpoint, send, Date.now());
  const { data: after } = await admin.from("webhook_deliveries").select("response_code, error").eq("id", row.id).maybeSingle();
  return { ok, message: ok ? `Delivered. It answered with ${after?.response_code}.` : `Not delivered. ${after?.error ?? "Try again."}` };
}

/** Payments whose day has come, once each. Demo companies and payments with no date are left out. */
export async function queueDuePayments(admin: SupabaseClient, today: string): Promise<void> {
  const { data, error } = await admin.from("client_payments").select("id, proposal_id, org_id, label, amount, due_date, organizations!inner(name, is_demo)").is("paid_on", null).eq("due_date", today);
  if (error) throw error;
  for (const p of data ?? []) {
    const org = p.organizations as unknown as { name: string; is_demo: boolean };
    if (org?.is_demo) continue;
    const { error: queueError } = await admin.rpc("fn_queue_webhook", { p_event: "payment.due", p_key: `${p.id}:${p.due_date}`, p_data: { payment_id: p.id, proposal_id: p.proposal_id, company_id: p.org_id, company: org?.name, payment: p.label, amount: p.amount, due_on: p.due_date } });
    if (queueError) throw queueError;
  }
}

export type DeliveryLog = { id: string; endpoint_id: string; event: string; status: string; attempts: number; response_code: number | null; error: string | null; created_at: string; attempted_at: string | null; next_attempt_at: string };
export const listDeliveries = (admin: SupabaseClient, page: number): Promise<Paged<DeliveryLog>> =>
  readPage<DeliveryLog>(() => admin.from("webhook_deliveries").select("id, endpoint_id, event, status, attempts, response_code, error, created_at, attempted_at, next_attempt_at", { count: "exact" }).order("created_at", { ascending: false }).order("id"), page);

export const deliveryResult = (d: Pick<DeliveryLog, "status" | "event" | "attempts" | "error">): string =>
  d.status === "delivered" ? "Delivered" : d.status === "failed" ? `Gave up${d.attempts > 1 ? ` after ${d.attempts} tries` : ""}. ${d.error ?? ""}`.trim() : d.attempts ? `Trying again. ${d.error ?? ""}`.trim() : `Waiting to send ${eventLabel(d.event).toLowerCase()}`;
