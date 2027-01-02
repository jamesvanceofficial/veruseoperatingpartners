// Browser only. Keeps the lead form's answers in this browser, so a refresh or a later visit goes on where they
// stopped, and remembers a form that was just sent. Storage can be blocked: the form then works without it.
import { readCarriedLead } from "@/modules/assessments/carryLead";
import { readForm, type FormState, type Hurt } from "./steps";

const KEY = "verus_lead_form";
const SENT_KEY = "verus_lead_form_sent";
const AD_KEY = "verus_ad_pain";
const KEEP_MS = 7 * 86_400_000;

export type Saved = { form: FormState; /** This browser's own name for the record a half-finished form is saved on. */ token: string };
export type Sent = { first: string; /** A call may be offered. */ canBook: boolean; /** /scan already knows who they are. */ bookHref: string };

const newToken = () => {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_");
};
export const blank = (form: FormState): Saved => ({ form, token: newToken() });

export function loadForm(): Saved | null {
  try {
    const v = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    const form = readForm(v?.form);
    return form && typeof v.token === "string" && Date.now() - Number(v.at) < KEEP_MS ? { form, token: v.token } : null;
  } catch {
    return null;
  }
}
export function saveForm(s: Saved): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify({ ...s, at: Date.now() }));
  } catch {
    // Blocked or full.
  }
}

/** The form went through: the answers go, and a refresh still shows the next step. */
export function saveSent(sent: Sent): void {
  try {
    window.localStorage.removeItem(KEY);
    window.sessionStorage.setItem(SENT_KEY, JSON.stringify(sent));
  } catch {
    // As above.
  }
}
export function loadSent(): Sent | null {
  // Once the assessment is done there is no next step to pick: the form is a new one again.
  if (!readCarriedLead()) return null;
  try {
    const v = JSON.parse(window.sessionStorage.getItem(SENT_KEY) ?? "null");
    return v && typeof v.first === "string" && typeof v.bookHref === "string" && v.bookHref.startsWith("/book") ? v : null;
  } catch {
    return null;
  }
}

const isHurt = (v: unknown): v is Hurt => v === "leads" || v === "jobs" || v === "invoices" || v === "me";
/** The pain point of the ad they arrived from, asked once by the ad's own tags. null: no ad, or none that matches. */
export async function adPain(signal: AbortSignal): Promise<Hurt | null> {
  try {
    const kept = window.sessionStorage.getItem(AD_KEY);
    if (kept !== null) return isHurt(kept) ? kept : null;
  } catch {
    // Asked again on the next page then.
  }
  const url = new URLSearchParams(window.location.search);
  const tags = new URLSearchParams(["utm_content", "utm_term"].flatMap((k) => (url.get(k) ? [[k, url.get(k)!]] : [])));
  if (!tags.size) return null;
  const { first } = await fetch(`/api/public/form-order?${tags}`, { signal }).then((r) => r.json());
  try {
    window.sessionStorage.setItem(AD_KEY, first ?? "");
  } catch {
    // As above.
  }
  return isHurt(first) ? first : null;
}
export const cameFromAd = (): boolean => /[?&]utm_(content|term)=/.test(window.location.search);
