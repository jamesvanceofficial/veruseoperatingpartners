// Server-only. The email service outreach goes out through: Resend, by the
// owner's decision (Stage 66), on the same verified domain as every other
// COMPASS email but from its own address. The sending itself is in
// automation/email.ts, with the rest.
import { outreachAddress, outreachEmailState, sendOutreachEmail, type OutreachMail } from "@/modules/automation/email";
import { isSignedBy } from "@/modules/integrations/signing";

export type { OutreachMail };
export type ProviderEvent =
  | { type: "delivered"; providerId: string }
  | { type: "bounced"; providerId: string; permanent: boolean; detail: string }
  | { type: "complained"; providerId: string }
  | { type: "unsubscribed"; email: string }
  | { type: "replied"; email: string; text: string };

export type OutreachProvider = {
  name: string;
  /** The address outreach comes from. */
  from: string;
  /** Throws when it wasn't accepted. */
  send(mail: OutreachMail): Promise<{ id: string }>;
  /** What became of one email. Null: nothing to report yet. Throws when it can't be asked. */
  lookUp(providerId: string): Promise<ProviderEvent | null>;
  /** Checks the service's own signature. Null: this call didn't come from it. */
  readEvents(headers: Headers, rawBody: string): Promise<ProviderEvent[] | null>;
};

export const NOT_SET_UP = "Email is not set up on the server, so nothing can be sent.";

/** Null only when the server has no email key or sender address at all. */
export function outreachProvider(): OutreachProvider | null {
  const from = outreachAddress();
  if (!process.env.RESEND_API_KEY || !from) return null;
  return { name: "Resend", from, send: sendOutreachEmail, lookUp: async (id) => eventOf(await outreachEmailState(id), id), readEvents: async (headers, body) => readResendEvents(headers, body, from, process.env.RESEND_WEBHOOK_SECRET) };
}

/** Resend doesn't say here whether a bounce was for good, so every one ends the emails to that address. */
export function eventOf(state: string, providerId: string): ProviderEvent | null {
  if (state === "delivered") return { type: "delivered", providerId };
  if (state === "complained") return { type: "complained", providerId };
  if (state === "bounced") return { type: "bounced", providerId, permanent: true, detail: "Resend reported it as bounced" };
  if (state === "suppressed") return { type: "bounced", providerId, permanent: true, detail: "Resend didn't send it: the address bounced or complained before" };
  return null;
}

type ResendEvent = { type?: string; data?: { email_id?: string; from?: string; bounce?: { type?: string; message?: string }; suppressed?: { message?: string } } };

/**
 * One call from Resend. Its account also sends for other sites, and it reports
 * on all of them: anything not from the outreach address is dropped unread.
 */
export function readResendEvents(headers: Headers, rawBody: string, from: string, secret: string | undefined, now = Date.now()): ProviderEvent[] | null {
  // The standard signature, under the header names Resend uses.
  const signed = new Headers(["id", "timestamp", "signature"].map((name): [string, string] => [`webhook-${name}`, headers.get(`svix-${name}`) ?? ""]));
  if (!secret || !isSignedBy(secret, signed, rawBody, now)) return null;
  const { type, data } = JSON.parse(rawBody) as ResendEvent;
  const sender = (data?.from?.match(/<([^<>]+)>/)?.[1] ?? data?.from ?? "").trim().toLowerCase();
  const providerId = data?.email_id;
  if (!providerId || sender !== from) return [];
  if (type === "email.delivered") return [{ type: "delivered", providerId }];
  if (type === "email.complained") return [{ type: "complained", providerId }];
  if (type === "email.bounced") return [{ type: "bounced", providerId, permanent: data.bounce?.type === "Permanent", detail: data.bounce?.message ?? "" }];
  // Resend refused it because the address bounced or complained before: just as dead.
  if (type === "email.suppressed") return [{ type: "bounced", providerId, permanent: true, detail: data.suppressed?.message ?? "" }];
  return [];
}
