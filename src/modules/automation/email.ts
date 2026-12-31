// Server-only. The one sender for every automated email (Stage 50).
//
// Two steps, always in this order:
//   queueEmail()   records the email under a unique key, BEFORE any send.
//                  Recording the same key twice fails, so nothing can be
//                  sent twice however often the job or a request runs.
//   deliverEmail() claims the recorded row, sends it through Resend and
//                  writes the outcome to communication_log.
// A failed or interrupted send is retried by the background job, with the
// same Resend idempotency key, so even a crash mid-send can't repeat it.
import { randomBytes } from "node:crypto";
import { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { renderEmail, type EmailContent } from "./templates";

const FROM_NAME = "James Vance, VERUS Operating Partners";
const MAX_ATTEMPTS = 5;
const CLAIM_TIMEOUT_MS = 10 * 60_000;
const UNIQUE_VIOLATION = "23505";

export const newToken = () => randomBytes(24).toString("base64url");
export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/** The bare address in LEAD_NOTIFICATION_FROM, which may be written "Name <address>". */
export function senderAddress(): string | null {
  const raw = process.env.LEAD_NOTIFICATION_FROM ?? "";
  return raw.match(/<([^<>]+)>/)?.[1]?.trim() || raw.trim() || null;
}

/** Outreach has its own address on the same verified domain, so it is never mistaken for a reply to a lead or a system email (Stage 66). */
export function outreachAddress(): string | null {
  const domain = senderAddress()?.split("@")[1];
  return domain ? `james@${domain.toLowerCase()}` : null;
}

/** Where replies and James's own notices go: the admin account's email. */
export async function adminContact(admin: SupabaseClient): Promise<{ id: string | null; email: string | null }> {
  const { data } = await admin.from("profiles").select("id, email").eq("role", "verus_admin").order("created_at", { ascending: true }).limit(1).maybeSingle();
  return { id: (data?.id as string) ?? null, email: (data?.email as string) ?? process.env.LEAD_NOTIFICATION_TO ?? null };
}

/** Where COMPASS itself receives replies (Stage 67): only once an email has really arrived there. Null: replies go to the owner's inbox. */
export async function replyAddress(admin: SupabaseClient): Promise<string | null> {
  const { data } = await admin.from("assistant_settings").select("reply_address, reply_address_ok_at").eq("id", 1).maybeSingle();
  return data?.reply_address_ok_at ? ((data.reply_address as string) ?? null) : null;
}

/** What the stop link ends. Anything about a call the person booked themselves, and the first reply to a form they sent, still arrives. */
export const isStoppable = (kind: string) => kind.startsWith("followup_") || kind.startsWith("proposal_reminder_") || kind === "missed_call" || kind.startsWith("pickup_") || kind.startsWith("assistant_");

export async function hasStopped(admin: SupabaseClient, email: string): Promise<boolean> {
  const { data, error } = await admin.from("email_stops").select("email").eq("email", normalizeEmail(email)).maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export type QueueInput = {
  /** Identifies this exact email. The same key can never be sent twice. */
  key: string;
  kind: string;
  orgId: string;
  leadId?: string | null;
  bookingId?: string | null;
  opportunityId?: string | null;
  content: EmailContent;
  invite?: { ics: string; method: "REQUEST" | "CANCEL" };
  /** After this, a late or retried send would be wrong (a reminder for a call that already started). */
  expiresAt: Date;
  /** Hold it until then; the background job sends it. */
  notBefore?: Date;
  /** The name in the From line, when it isn't James (Stage 67). */
  fromName?: string;
} & (
  | { audience: "visitor"; to: string; stopToken: string }
  /** About an agreement or a login they already have, so it carries no stop link. Recorded as "visitor". */
  | { audience: "client"; to: string }
  | { audience: "staff" }
);

type Payload = { html: string; text: string; log: string; stopToken: string | null; invite: { ics: string; method: string } | null; fromName?: string };

/** Records one email. Returns its id, or null when it was already recorded or there is nobody to send to. */
export async function queueEmail(admin: SupabaseClient, input: QueueInput): Promise<string | null> {
  const to = input.audience !== "staff" ? normalizeEmail(input.to) : (await adminContact(admin)).email;
  if (!to) return null;
  const stopToken = input.audience === "visitor" ? input.stopToken : null;
  const rendered = renderEmail(input.content, stopToken ? `${SITE_URL}/stop/${stopToken}` : null, input.audience !== "staff");
  const payload: Payload = { ...rendered, stopToken, invite: input.invite ?? null, ...(input.fromName ? { fromName: input.fromName.replace(/["\r\n<>]/g, "") } : {}) };
  const { data, error } = await admin
    .from("automated_emails")
    .insert({
      dedupe_key: input.key,
      kind: input.kind,
      audience: input.audience === "staff" ? "staff" : "visitor",
      org_id: input.orgId,
      lead_id: input.leadId ?? null,
      booking_id: input.bookingId ?? null,
      opportunity_id: input.opportunityId ?? null,
      recipient: to,
      subject: input.content.subject.replace(/[\r\n]+/g, " ").slice(0, 200),
      payload,
      expires_at: input.expiresAt.toISOString(),
      not_before: input.notBefore?.toISOString() ?? null,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === UNIQUE_VIOLATION) return null;
    throw error;
  }
  return data.id as string;
}

type Row = {
  id: string;
  dedupe_key: string;
  kind: string;
  audience: "visitor" | "staff";
  org_id: string;
  opportunity_id: string | null;
  recipient: string;
  subject: string;
  payload: Payload;
  status: string;
  attempts: number;
  attempted_at: string | null;
  expires_at: string;
  not_before: string | null;
  log_id: string | null;
};

/** Sends one recorded email. Never throws: the outcome lands on the row and in communication_log. */
export async function deliverEmail(admin: SupabaseClient, id: string): Promise<void> {
  try {
    const { data } = await admin.from("automated_emails").select("*").eq("id", id).maybeSingle();
    const row = data as Row | null;
    if (!row || row.attempts >= MAX_ATTEMPTS) return;
    if (row.not_before && Date.parse(row.not_before) > Date.now()) return;
    const interrupted = row.status === "sending" && Date.now() - Date.parse(row.attempted_at ?? "") > CLAIM_TIMEOUT_MS;
    if (row.status !== "queued" && row.status !== "failed" && !interrupted) return;

    // Claim it. Matching on the attempt count means two runs can't both win.
    const { data: claimed, error: claimError } = await admin
      .from("automated_emails")
      .update({ status: "sending", attempts: row.attempts + 1, attempted_at: new Date().toISOString() })
      .eq("id", id)
      .eq("status", row.status)
      .eq("attempts", row.attempts)
      .select("id");
    if (claimError) throw claimError;
    if (!claimed?.length) return;

    if (row.audience === "visitor" && isStoppable(row.kind) && (await hasStopped(admin, row.recipient))) {
      return await finish(admin, row, { status: "stopped", result: "Not sent: they asked for no more follow-up email" });
    }
    if (Date.parse(row.expires_at) <= Date.now()) {
      return await finish(admin, row, { status: "failed", attempts: MAX_ATTEMPTS, error: "Too late to send", result: "Not sent: too late to be useful" });
    }

    const apiKey = process.env.RESEND_API_KEY;
    const from = senderAddress();
    if (!apiKey || !from) return await finish(admin, row, { status: "failed", error: "Email is not set up on the server", result: "Failed: email is not set up on the server" });

    const { payload } = row;
    const replyTo = (/^(assistant|pickup)_/.test(row.kind) ? await replyAddress(admin) : null) ?? (await adminContact(admin)).email;
    let failure: string | null = null;
    let providerId: string | null = null;
    try {
      const { data: sent, error } = await new Resend(apiKey).emails.send(
        {
          from: `"${payload.fromName ?? FROM_NAME}" <${from}>`,
          to: row.recipient,
          ...(replyTo && row.audience === "visitor" ? { replyTo } : {}),
          subject: row.subject,
          html: payload.html,
          text: payload.text,
          ...(payload.stopToken
            ? {
                headers: {
                  "List-Unsubscribe": `<${SITE_URL}/api/public/stop?token=${payload.stopToken}>`,
                  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
                },
              }
            : {}),
          ...(payload.invite
            ? { attachments: [{ filename: "invite.ics", content: Buffer.from(payload.invite.ics).toString("base64"), contentType: `text/calendar; charset=utf-8; method=${payload.invite.method}` }] }
            : {}),
        },
        { idempotencyKey: row.dedupe_key.slice(0, 256) }
      );
      if (error) failure = error.message;
      providerId = sent?.id ?? null;
    } catch (err) {
      failure = err instanceof Error ? err.message : String(err);
    }
    if (failure) {
      console.error(`[automation] email ${row.id} failed (attempt ${row.attempts + 1}): ${failure}`);
      return await finish(admin, row, { status: "failed", error: failure, result: `Failed: ${failure}` });
    }
    await finish(admin, row, { status: "sent", providerId, result: "Sent" });
  } catch (err) {
    console.error(`[automation] email ${id} could not be processed:`, err instanceof Error ? err.message : err);
  }
}

async function finish(admin: SupabaseClient, row: Row, o: { status: string; result: string; error?: string; providerId?: string | null; attempts?: number }): Promise<void> {
  const now = new Date().toISOString();
  const { error } = await admin
    .from("automated_emails")
    .update({
      status: o.status,
      error: o.error ?? null,
      provider_id: o.providerId ?? null,
      ...(o.attempts ? { attempts: o.attempts } : {}),
      ...(o.status === "sent" ? { sent_at: now } : {}),
    })
    .eq("id", row.id);
  if (error) console.error(`[automation] email ${row.id} outcome not saved:`, error.message);

  // One timeline entry per email, updated if a retry changes the outcome.
  if (row.log_id) {
    await admin.from("communication_log").update({ result: o.result, occurred_at: now }).eq("id", row.log_id);
    return;
  }
  const { data: log, error: logError } = await admin
    .from("communication_log")
    .insert({
      org_id: row.org_id,
      opportunity_id: row.opportunity_id,
      type: "email",
      direction: "outbound",
      subject: row.subject,
      body: row.payload.log,
      recipient: row.recipient,
      result: o.result,
      occurred_at: now,
    })
    .select("id")
    .single();
  if (logError) console.error(`[automation] email ${row.id} not logged:`, logError.message);
  else await admin.from("automated_emails").update({ log_id: log.id }).eq("id", row.id);
}

export type OutreachMail = { to: string; subject: string; text: string; replyTo: string | null; headers: Record<string, string>; /** The same for every retry of one email. */ idempotencyKey: string };

/** One outreach email (Stage 66). modules/outreach records it first, and decides who gets one and when. Throws when it wasn't accepted. */
export async function sendOutreachEmail(mail: OutreachMail): Promise<{ id: string }> {
  const [apiKey, from] = [process.env.RESEND_API_KEY, outreachAddress()];
  if (!apiKey || !from) throw new Error("Email is not set up on the server");
  const { data, error } = await new Resend(apiKey).emails.send(
    { from: `"${FROM_NAME}" <${from}>`, to: mail.to, ...(mail.replyTo ? { replyTo: mail.replyTo } : {}), subject: mail.subject, text: mail.text, headers: mail.headers },
    { idempotencyKey: mail.idempotencyKey.slice(0, 256) }
  );
  if (error || !data) throw new Error(error?.message ?? "Resend gave no answer");
  return { id: data.id };
}

/** The last thing that happened to an outreach email, in Resend's word for it. */
export async function outreachEmailState(id: string): Promise<string> {
  const { data, error } = await new Resend(process.env.RESEND_API_KEY).emails.get(id);
  if (error || !data) throw new Error(error?.message ?? "Resend gave no answer");
  return data.last_event;
}

/** Records and sends in one go, for callers that don't need to answer a visitor first. */
export async function sendNow(admin: SupabaseClient, input: QueueInput): Promise<boolean> {
  const id = await queueEmail(admin, input);
  if (!id) return false;
  await deliverEmail(admin, id);
  return true;
}

export type OpenEmail = { id: string; dedupe_key: string; kind: string; lead_id: string | null; booking_id: string | null; created_at: string };

/** Everything recorded, due and not yet sent: new, failed, or interrupted mid-send. */
export async function listOpenEmails(admin: SupabaseClient): Promise<OpenEmail[]> {
  const { data, error } = await admin
    .from("automated_emails")
    .select("id, dedupe_key, kind, lead_id, booking_id, created_at")
    .in("status", ["queued", "sending", "failed"])
    .lt("attempts", MAX_ATTEMPTS)
    .or(`not_before.is.null,not_before.lte."${new Date().toISOString()}"`)
    .order("created_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as OpenEmail[];
}

/** Closes a recorded email that no longer applies (they booked before a retry went out). */
export async function dropEmail(admin: SupabaseClient, id: string, reason: string): Promise<void> {
  await admin.from("automated_emails").update({ status: "stopped", error: reason }).eq("id", id).in("status", ["queued", "failed"]);
}

/**
 * A notice to the owner that belongs to no company, so it has no row in
 * automated_emails: the watch list, an integration that broke, an outreach
 * reply or pause. It can only ever go to the owner's own address. The key makes
 * a repeat of the same notice within a day arrive once. Returns what went
 * wrong, or null when it was sent.
 */
export async function notifyOwner(admin: SupabaseClient, key: string, message: { subject: string; text: string; html?: string }): Promise<string | null> {
  const [to, from, apiKey] = [(await adminContact(admin)).email, senderAddress(), process.env.RESEND_API_KEY];
  if (!to || !from || !apiKey) return "Email is not set up on the server";
  try {
    const { error } = await new Resend(apiKey).emails.send(
      { from: `"VERUS COMPASS" <${from}>`, to, subject: message.subject.replace(/[\r\n]+/g, " ").slice(0, 200), text: message.text, ...(message.html ? { html: message.html } : {}) },
      { idempotencyKey: key.slice(0, 256) }
    );
    return error?.message ?? null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
