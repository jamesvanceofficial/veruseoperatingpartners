// Pure, and safe in the browser. The one agreement on every lead form (Stage
// 67). The words live here once: what is on screen is what is recorded.

/** Reproduce exactly. The two link labels sit inside it word for word. */
export const AGREEMENT = "I agree to the Terms and Privacy Policy and to receive texts and emails from VERUS Operating Partners.";
export const AGREEMENT_NOTE = "Message and data rates may apply. Message frequency varies. Reply STOP to stop, HELP for help.";
export const AGREEMENT_MISSED = "Please tick the box to agree, then send the form.";
export const AGREEMENT_LINKS = { Terms: "/terms", "Privacy Policy": "/privacy" } as const;

/** When, where and to which words someone agreed. */
export type Consent = { at: string; page: string; text: string };

/** From a submitted form: the record to keep, or null when the box wasn't ticked. The words are ours, never the browser's. */
export function readConsent(body: { agreed?: unknown; page?: unknown } | null, now: Date = new Date()): Consent | null {
  if (body?.agreed !== true) return null;
  const page = typeof body.page === "string" && /^\/[\w/-]{0,120}$/.test(body.page) ? body.page : "unknown page";
  return { at: now.toISOString(), page, text: `${AGREEMENT} ${AGREEMENT_NOTE}` };
}

export const consentColumns = (c: Consent | null | undefined) => (c ? { consent_at: c.at, consent_page: c.page, consent_text: c.text } : {});
