// Server-only. The Meta access key: encrypted before it is stored, in a
// table no login can read. It is never sent to a browser and never logged.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const NAME = "meta_access_key";

function cipherKey(): Buffer {
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!secret) throw new Error("The server's own secret is not set.");
  return Buffer.from(hkdfSync("sha256", secret, "verus-marketing", NAME, 32));
}

export async function saveMetaKey(admin: SupabaseClient, value: string): Promise<void> {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", cipherKey(), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  const ciphertext = [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
  const now = new Date().toISOString();
  const { error } = await admin.from("marketing_secrets").upsert({ name: NAME, ciphertext, updated_at: now });
  if (error) throw error;
  const { error: stampError } = await admin.from("marketing_settings").update({ meta_key_saved_at: now }).eq("id", 1);
  if (stampError) throw stampError;
}

/** Null when no key has been saved. */
export async function readMetaKey(admin: SupabaseClient): Promise<string | null> {
  const { data, error } = await admin.from("marketing_secrets").select("ciphertext").eq("name", NAME).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  try {
    const [iv, tag, body] = (data.ciphertext as string).split(".").map((p) => Buffer.from(p, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", cipherKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
  } catch {
    // The server's own secret changed since it was saved.
    throw new Error("The saved access key can't be read any more. Paste it again in Settings > Integrations.");
  }
}
