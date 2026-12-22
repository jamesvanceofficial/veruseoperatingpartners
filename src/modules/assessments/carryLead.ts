// Browser only. Stage 52 — /start's hero form hands its details to the free
// assessment so nobody is asked twice. Session storage, never the address
// bar: the page carries ad tags, and the token is the lead's private link.

const KEY = "verus_assessment_lead";

export type CarriedLead = { token: string; fullName: string; companyName: string; email: string; phone: string };

/** Stores the just-created lead for /scan. False when there is no lead token or storage is blocked. */
export function carryToAssessment(payload: unknown, details: Omit<CarriedLead, "token">): boolean {
  const token = (payload as { data?: { booking?: { token?: unknown } | null } } | null)?.data?.booking?.token;
  if (typeof token !== "string" || !token) return false;
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify({ token, ...details }));
    return true;
  } catch {
    return false;
  }
}

/** The raw stored string, so it can be read with useSyncExternalStore. */
export function readCarriedLead(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function parseCarriedLead(raw: string | null): CarriedLead | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw);
    return typeof v?.token === "string" && typeof v.fullName === "string" && typeof v.companyName === "string" && typeof v.email === "string" ? { phone: "", ...v } : null;
  } catch {
    return null;
  }
}

export function clearCarriedLead(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing stored.
  }
}
