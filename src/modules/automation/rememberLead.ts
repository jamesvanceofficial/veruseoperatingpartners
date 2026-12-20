// Browser only. Carries a just-submitted lead from the form to the
// thank-you page without putting their private link in the address bar.

const KEY = "verus_lead";

export type RememberedLead = { token: string; needsPhone: boolean };

export function rememberLead(payload: unknown): void {
  const booking = (payload as { data?: { booking?: RememberedLead | null } } | null)?.data?.booking;
  try {
    if (booking?.token) window.sessionStorage.setItem(KEY, JSON.stringify(booking));
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked: the thank-you page asks for their details instead.
  }
}

/** The raw stored string, so it can be read with useSyncExternalStore. */
export function readLead(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}
