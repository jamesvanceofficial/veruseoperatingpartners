// Server-only. Limits per internet address for the public chat, held in memory
// for an hour and never written down. Each conversation has its own limit in web.ts.
const WINDOW_MS = 60 * 60_000;
const LIMITS = { open: 40, send: 80, details: 15 } as const;
const hits = new Map<string, number[]>();

export function chatTooMany(request: Request, what: keyof typeof LIMITS, now = Date.now()): boolean {
  const key = `${what} ${(request.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown"}`;
  if (hits.size > 5000) for (const [k, times] of hits) if (now - times[times.length - 1] > WINDOW_MS) hits.delete(k);
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMITS[what]) return true;
  hits.set(key, [...recent, now]);
  return false;
}
