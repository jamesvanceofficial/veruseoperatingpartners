// Server-only. How a webhook proves who sent it: the public "Standard
// Webhooks" way (standardwebhooks.com), the same for what COMPASS sends and
// what it accepts. HMAC-SHA256 over "<id>.<timestamp>.<body>".
import { createHmac, randomBytes } from "node:crypto";
import { sameSecret } from "./secretBox";

export const newWebhookSecret = (): string => `whsec_${randomBytes(24).toString("base64")}`;

const keyOf = (secret: string): Buffer => Buffer.from(secret.replace(/^whsec_/, ""), "base64");

export const signature = (secret: string, id: string, timestamp: string, body: string): string => `v1,${createHmac("sha256", keyOf(secret)).update(`${id}.${timestamp}.${body}`).digest("base64")}`;

export function signedHeaders(secret: string, id: string, body: string, now: number): Record<string, string> {
  const timestamp = String(Math.floor(now / 1000));
  return { "webhook-id": id, "webhook-timestamp": timestamp, "webhook-signature": signature(secret, id, timestamp, body) };
}

const TOLERANCE_SECONDS = 5 * 60;

/** True when the body really came from someone holding the secret, within the last five minutes. */
export function isSignedBy(secret: string, headers: Headers, body: string, now: number): boolean {
  const [id, timestamp, given] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((h) => headers.get(h));
  if (!id || !timestamp || !given || !/^\d{1,12}$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > TOLERANCE_SECONDS) return false;
  const expected = signature(secret, id, timestamp, body);
  // Several may be sent, separated by spaces, while a secret is being replaced.
  return given.split(" ").some((s) => sameSecret(s, expected));
}
