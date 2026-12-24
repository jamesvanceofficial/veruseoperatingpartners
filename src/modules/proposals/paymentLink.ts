/** Pure. A payment link has to be a full https address, since it becomes a button in the client's email. Returns the clean link, null for blank, or false when it isn't one. */
export function cleanPaymentLink(value: unknown): string | null | false {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return url.protocol === "https:" && !url.username && !url.password && url.hostname.includes(".") && raw.length <= 500 ? url.toString() : false;
  } catch {
    return false;
  }
}
