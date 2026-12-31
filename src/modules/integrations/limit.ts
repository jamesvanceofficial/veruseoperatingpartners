// Server-only. A small in-memory limit, per key or per inbound address.
const WINDOW_MS = 60_000;
const hits = new Map<string, { since: number; count: number }>();

/** null: go ahead. "just now": this call is the first one over the limit. "still": so were the ones before it. */
export function perMinute(who: string, limit: number, now = Date.now()): null | "just now" | "still" {
  for (const [key, h] of hits) if (now - h.since >= WINDOW_MS) hits.delete(key);
  const h = hits.get(who) ?? { since: now, count: 0 };
  h.count++;
  hits.set(who, h);
  return h.count <= limit ? null : h.count === limit + 1 ? "just now" : "still";
}
