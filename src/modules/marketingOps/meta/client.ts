// Server-only. The only way this app talks to Meta, and it can only send
// GET requests: there is deliberately no POST or DELETE helper, so nothing
// in COMPASS can create, edit, pause or delete anything at Meta.

const VERSION = "v26.0";
const BASE = `https://graph.facebook.com/${VERSION}`;

/** `message` is safe to store and show: it never contains the key. */
export class MetaError extends Error {}

type Params = Record<string, string | number | undefined>;
type ApiError = { message?: string; code?: number; error_subcode?: number; error_user_msg?: string };

/** Meta repeats a malformed key back in its own error text, so the key is always cut out. */
export const redact = (text: string, key: string) => text.split(key).join("[key]").replace(/EA[A-Za-z0-9]{20,}/g, "[key]").slice(0, 300);

function explain(e: ApiError | undefined, status: number, key: string): string {
  const code = e?.code;
  if (code === 190 || code === 102) return "The Meta access key has expired or isn't valid. Paste a new one in Settings > Integrations.";
  if (code === 10 || code === 294 || (code !== undefined && code >= 200 && code <= 299)) return "The Meta access key isn't allowed to read this ad account. It needs permission to read ads, which Facebook lists as \"ads_read\".";
  if (code === 4 || code === 17 || code === 32 || code === 613 || (code !== undefined && code >= 80000 && code <= 80014)) return "Meta is limiting requests for now. The next hourly sync will try again.";
  if (code === 100 && e?.error_subcode === 33) return "Meta can't find that ad account, or the key has no access to it. Check the ad account ID.";
  return `Meta answered with an error: ${redact(e?.error_user_msg ?? e?.message ?? `HTTP ${status}`, key)}`;
}

export async function metaGet<T>(key: string, path: string, params: Params = {}): Promise<T> {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined) qs.set(k, String(v));
  let res: Response;
  try {
    // The key travels in a header, never in the address.
    res = await fetch(`${BASE}/${path}?${qs}`, { method: "GET", headers: { Authorization: `Bearer ${key}` }, cache: "no-store", signal: AbortSignal.timeout(45_000) });
  } catch {
    throw new MetaError("Meta couldn't be reached.");
  }
  const body = (await res.json().catch(() => null)) as (T & { error?: ApiError }) | null;
  if (!res.ok || !body || body.error) throw new MetaError(explain(body?.error, res.status, key));
  return body;
}

/** Every page of a list. Follows cursors, because Meta's ready-made "next" address contains the key. */
export async function metaList<T>(key: string, path: string, params: Params): Promise<T[]> {
  const out: T[] = [];
  let after: string | undefined;
  for (let page = 0; page < 200; page++) {
    const r = await metaGet<{ data?: T[]; paging?: { next?: string; cursors?: { after?: string } } }>(key, path, { ...params, after });
    out.push(...(r.data ?? []));
    after = r.paging?.next ? r.paging.cursors?.after : undefined;
    if (!after) return out;
  }
  throw new MetaError("Meta returned more pages than expected.");
}

export type AccountInfo = { name: string; currency: string; timezone_name: string };
export const getAccount = (key: string, accountId: string) => metaGet<AccountInfo>(key, `act_${accountId}`, { fields: "name,currency,timezone_name" });
