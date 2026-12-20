// Browser only. The anonymous visit id: a random number kept in this
// browser for 90 days, tied to nothing about the person.

const KEY = "verus_visit";
const LIFE_MS = 90 * 24 * 60 * 60_000;

function randomId(): string {
  // randomUUID needs a secure page; the fallback keeps plain-http previews working.
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let inMemory: string | null = null;

export function getVisitId(): string {
  try {
    const saved = JSON.parse(window.localStorage.getItem(KEY) ?? "null") as { id?: string; at?: number } | null;
    if (saved?.id && saved.at && Date.now() - saved.at < LIFE_MS) return saved.id;
    const id = randomId();
    window.localStorage.setItem(KEY, JSON.stringify({ id, at: Date.now() }));
    return id;
  } catch {
    // Storage blocked: one id for as long as the page stays open.
    return (inMemory ??= randomId());
  }
}
