// Server-only. A small in-memory limit for the public booking endpoint.
// Addresses are held in memory for an hour at most and never written down.

const WINDOW_MS = 60 * 60_000;
const hits = new Map<string, number[]>();

/** `what` keeps one endpoint's count apart from another's. */
export function tooMany(request: Request, limit: number, what = ""): boolean {
  const who = what + ((request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown");
  const now = Date.now();
  for (const [key, times] of hits) if (now - times[times.length - 1] > WINDOW_MS) hits.delete(key);
  const recent = (hits.get(who) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) return true;
  hits.set(who, [...recent, now]);
  return false;
}
