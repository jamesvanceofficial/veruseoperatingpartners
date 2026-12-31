// Server-only. Every secret the Integrations screen saves is encrypted here
// before it is stored, with a key made from the server's own secret. It is
// opened only to be used, never sent to a browser and never logged.
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";

/** What the secret is for. One saved for one purpose can't be opened as another. */
export type SecretPurpose = "connection" | "webhook-out" | "webhook-in";

function cipherKey(purpose: SecretPurpose): Buffer {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("The server's own secret is not set.");
  return Buffer.from(hkdfSync("sha256", secret, "verus-integrations", purpose, 32));
}

export function seal(purpose: SecretPurpose, value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(purpose), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function open(purpose: SecretPurpose, sealed: string): string {
  try {
    const [iv, tag, body] = sealed.split(".").map((p) => Buffer.from(p, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", cipherKey(purpose), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    // The server's own secret changed since it was saved. Says nothing about the value.
    throw new Error("The saved secret can't be read any more. Save it again.");
  }
}

/** All that is ever shown again. A short secret shows nothing: four characters of eight would give half of it away. */
export const last4 = (value: string): string => (value.length >= 12 ? value.slice(-4) : "");

export const sha256 = (value: string): string => createHash("sha256").update(value).digest("hex");

/** Compares without giving away, by how long it takes, how much of a guess was right. */
export const sameSecret = (a: string, b: string): boolean => timingSafeEqual(Buffer.from(sha256(a)), Buffer.from(sha256(b)));

/** Cuts a secret out of a message before it is saved or shown, however the other side echoed it. */
export function withoutSecrets(message: string, secrets: (string | null | undefined)[]): string {
  let out = message;
  for (const s of secrets) if (s && s.length >= 4) for (const form of [s, encodeURIComponent(s), Buffer.from(s).toString("base64")]) out = out.split(form).join("(hidden)");
  return out.replace(/[\r\n]+/g, " ").slice(0, 300);
}
