// Pure, and safe in the browser. The rules of Marketing > Outreach: who may be
// a prospect, what an email says, when one may go out, and when a campaign
// must stop. No DB access.
import { isFederalHoliday } from "@/modules/automation/holidays";
import { firstName, safeText } from "@/modules/automation/templates";
import { dateIn, zonedParts } from "@/modules/automation/time";
import { SITE_ADDRESS } from "@/modules/marketing/positioning";
import type { RawProspect } from "./csv";

// ---------- who may be a prospect ----------

export type ProspectInput = {
  email: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  company: string | null;
  phone: string | null;
  industry: string | null;
  employee_count: number | null;
  city: string | null;
  state: string | null;
  website: string | null;
  linkedin: string | null;
  /** Stage 76. Words or a range: "2 to 20". */
  team_size: string | null;
  facebook: string | null;
  /** The page they were found on. */
  found_at: string | null;
  /** In a sentence, from whoever built the list. */
  why_fit: string | null;
  /** Anything else that was sent about them, under the name it was sent with. */
  extra: Record<string, string>;
};

const ADDRESS = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
export const isEmailAddress = (email: string): boolean => email.length <= 200 && ADDRESS.test(email) && !/^\.|\.@|\.\./.test(email);

const ROLES = new Set(
  "info sales admin administrator support contact contactus office hello help helpdesk billing accounts accounting accountspayable accountsreceivable ap ar hr humanresources jobs careers recruiting marketing team staff mail email enquiries enquiry inquiries inquiry service services customerservice customercare noreply donotreply postmaster webmaster hostmaster abuse spam security privacy legal compliance dispatch reception frontdesk orders order invoices invoice payments payroll purchasing press media news newsletter feedback general main company all everyone".split(" ")
);
/** An address that belongs to a job or a department, not a person: info@, sales@. */
export const isRoleAddress = (email: string): boolean => ROLES.has(email.split("@")[0].replace(/[._+-]|\d+$/g, ""));

/** Reserved for examples (RFC 2606): nobody can have one. They import, so a test can be run, and nothing is ever sent to them. */
export const isTestAddress = (email: string): boolean => /@([a-z0-9-]+\.)*example\.(com|net|org)$/.test(email);

const clean = (v: unknown, max: number): string | null => (typeof v === "string" || typeof v === "number" ? String(v).replace(/[\s\p{C}]+/gu, " ").trim().slice(0, max).trim() || null : null);

const EXTRA_MAX = 30;
/** What is left of a record once the fields we know are taken out: short texts, at most 30 of them. */
export function readExtra(raw: Record<string, unknown>): Record<string, string> {
  const words = (v: unknown, deep = 0): string | null => {
    if (typeof v === "boolean") return v ? "Yes" : "No";
    if (Array.isArray(v)) return clean(v.map((x) => words(x, deep + 1)).filter(Boolean).join(", "), 500);
    if (v && typeof v === "object") return deep > 2 ? null : clean(Object.entries(v).map(([k, x]) => [plainLabel(k), words(x, deep + 1)]).filter(([, x]) => x).map((x) => x.join(": ")).join(", "), 500);
    return clean(v, 500);
  };
  return Object.fromEntries(Object.entries(raw).flatMap(([k, v]) => { const [key, value] = [clean(k, 60), words(v)]; return key && value ? [[key, value]] : []; }).slice(0, EXTRA_MAX));
}
/** "years_inBusiness" -> "Years in business" */
export function plainLabel(key: string): string {
  const words = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

export function toProspect(raw: { [K in keyof RawProspect]?: unknown } & { extra?: Record<string, string> }): ProspectInput {
  const full = clean(raw.full_name, 160);
  const count = String(raw.employee_count ?? "").replace(/[,\s]/g, "");
  return {
    email: String(raw.email ?? "").trim().toLowerCase().replace(/^mailto:/, "").slice(0, 300),
    first_name: clean(raw.first_name, 80) ?? full?.split(" ")[0] ?? null,
    last_name: clean(raw.last_name, 80) ?? (full?.split(" ").slice(1).join(" ") || null),
    title: clean(raw.title, 160),
    company: clean(raw.company, 160),
    phone: clean(raw.phone, 40)?.replace(/^'/, "") ?? null,
    industry: clean(raw.industry, 120),
    // "11-50" is a range, not a count: it is left empty instead of guessed.
    employee_count: /^\d{1,7}$/.test(count) ? Number(count) : null,
    city: clean(raw.city, 80),
    state: clean(raw.state, 80),
    website: clean(raw.website, 200),
    linkedin: clean(raw.linkedin, 300),
    team_size: clean(raw.team_size, 40),
    facebook: clean(raw.facebook, 300),
    found_at: clean(raw.found_at, 500),
    why_fit: clean(raw.why_fit, 500),
    extra: raw.extra ?? {},
  };
}

export const REMOVED_LABELS = {
  no_email: "No email address",
  bad_format: "Not a real email address",
  role_address: "Shared address, like info@ or sales@",
  no_mail_server: "Their domain has no mail server",
  duplicate: "Twice in this file",
  prospect: "Already a prospect",
  stopped: "On the stop list",
  disqualified: "Marked as not a fit before",
  client: "Already a client",
  lead: "Already a lead",
  contact: "Already a contact",
} as const;
export type RemovedReason = keyof typeof REMOVED_LABELS;

export type Sorted = { kept: ProspectInput[]; removed: { email: string; name: string; reason: RemovedReason }[] };

/**
 * Who stays and who goes. `known` is what the database says about an address
 * (fn_outreach_known); `noMail` the domains with no mail server.
 */
export function sortProspects(rows: ProspectInput[], known: Map<string, RemovedReason>, noMail: Set<string>): Sorted {
  const out: Sorted = { kept: [], removed: [] };
  const seen = new Set<string>();
  for (const p of rows) {
    const reason: RemovedReason | null = !p.email
      ? "no_email"
      : !isEmailAddress(p.email)
        ? "bad_format"
        : seen.has(p.email)
          ? "duplicate"
          : (known.get(p.email) ?? (isRoleAddress(p.email) ? "role_address" : noMail.has(domainOf(p.email)) ? "no_mail_server" : null));
    if (p.email) seen.add(p.email);
    if (reason) out.removed.push({ email: p.email, name: [p.first_name, p.last_name].filter(Boolean).join(" "), reason });
    else out.kept.push(p);
  }
  return out;
}
export const domainOf = (email: string): string => email.split("@")[1] ?? "";
export const countReasons = (removed: Sorted["removed"]): Partial<Record<RemovedReason, number>> => removed.reduce<Partial<Record<RemovedReason, number>>>((n, r) => ({ ...n, [r.reason]: (n[r.reason] ?? 0) + 1 }), {});

/** "vip, denver , VIP" -> ["vip", "denver"] */
export const readTags = (value: unknown): string[] => [...new Set((Array.isArray(value) ? value : String(value ?? "").split(",")).map((t) => String(t).replace(/\s+/g, " ").trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 20);

// ---------- what an email says ----------

export const MERGE_FIELDS = ["first_name", "company", "link"] as const;

/** Fills in the merge fields. A name or company that doesn't look like one is left out: "Hi there", "your company". */
export function fillIn(text: string, p: { first_name: string | null; company: string | null }, link: string): string {
  const values: Record<string, string> = { first_name: firstName(p.first_name ?? "") ?? "there", company: safeText(p.company ?? "") ?? "your company", link };
  return text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (whole, key: string) => values[key] ?? whole);
}

/** Added to every email when it is built, so it can't be edited away. */
export const outreachFooter = (stopUrl: string): string => `\n\n--\nVERUS Operating Partners LLC, ${SITE_ADDRESS}\nTo stop these emails: ${stopUrl}`;

/** What is wrong with a campaign email, or null. */
export function stepProblem(step: { subject: string; body: string; day_offset: number }): string | null {
  const subject = step.subject.trim();
  const body = step.body.trim();
  if (!subject) return "Write a subject.";
  if (subject.length > 120) return "Keep the subject under 120 characters.";
  if (/^(re|fwd?):/i.test(subject)) return 'A subject can\'t start with "Re:" or "Fwd:". It would claim a conversation that never happened.';
  if (/\{\{\s*link\s*\}\}/.test(subject)) return "The link belongs in the email, not in the subject.";
  if (!body) return "Write the email.";
  if (body.length > 5000) return "Keep the email under 5,000 characters.";
  const unknown = [...`${subject}\n${body}`.matchAll(/\{\{([^{}]*)\}\}/g)].map((m) => m[1].trim()).find((f) => !(MERGE_FIELDS as readonly string[]).includes(f));
  if (unknown !== undefined) return `COMPASS can't fill in {{${unknown}}}. Use {{first_name}}, {{company}} or {{link}}.`;
  if ((body.match(/\{\{\s*link\s*\}\}/g) ?? []).length !== 1) return "The email needs {{link}} exactly once. That is the prospect's own link to the free assessment.";
  if (/https?:\/\/|www\./i.test(body)) return "Only one link per email: {{link}}. Take the other one out.";
  if (!Number.isInteger(step.day_offset) || step.day_offset < 0 || step.day_offset > 90) return "The day has to be a whole number from 0 to 90.";
  return null;
}

/** Each email later than the one before it, the first on day 0. */
export function stepsProblem(steps: { number: number; day_offset: number }[]): string | null {
  const inOrder = [...steps].sort((a, b) => a.number - b.number);
  if (inOrder[0] && inOrder[0].day_offset !== 0) return "The first email goes out on day 0.";
  return inOrder.some((s, i) => i > 0 && s.day_offset <= inOrder[i - 1].day_offset) ? "Each email has to come later than the one before it." : null;
}

// ---------- when one may go out ----------

export const OUTREACH_ZONE = "America/New_York";
const OPENS = 9 * 60;
const CLOSES = 16 * 60;
const DAY = 86_400_000;

export type Ramp = { daily_start: number; weekly_step: number; daily_max: number };
/** The most that may go out on a day: rises once a week from the first day anything was sent. */
export function dailyLimit(s: Ramp, firstDay: string | null, today: string): number {
  const weeks = firstDay ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(firstDay)) / (7 * DAY))) : 0;
  return Math.min(s.daily_start + s.weekly_step * weeks, Math.max(s.daily_max, 1));
}

/** Minutes left today in which to send, or 0: weekdays, 9:00 AM to 4:00 PM Eastern, never on a federal holiday. */
export function minutesLeft(now: Date): number {
  const p = zonedParts(now, OUTREACH_ZONE);
  const minute = p.hour * 60 + p.minute;
  if (p.weekday === 0 || p.weekday === 6 || isFederalHoliday(dateIn(now, OUTREACH_ZONE))) return 0;
  return minute >= OPENS && minute < CLOSES ? CLOSES - minute : 0;
}

/** Minutes to wait before the next one: what is left of the day shared out, never evenly. `random` is from 0 to 1. */
export function nextGap(minutes: number, stillToSend: number, random: number): number {
  return Math.max(2, (minutes / Math.max(1, stillToSend)) * (0.5 + random));
}

// ---------- when a campaign must stop ----------

export const PAUSE_WINDOW = 200;
export type PauseLimits = { bounce_pause_percent: number; complaint_pause_percent: number };

/** Why a campaign must pause, judged on its last 200 sends (or all of them, while there are fewer), or null. */
export function pauseReason(lastSends: { bounced: boolean; complained: boolean }[], limits: PauseLimits): string | null {
  const sends = lastSends.slice(0, PAUSE_WINDOW);
  if (!sends.length) return null;
  const share = (n: number) => (n / sends.length) * 100;
  const say = (n: number, word: string, limit: number) => `${n} of the last ${sends.length} emails ${word} (${share(n).toFixed(1)}%). The limit is ${limit}%.`;
  const bounced = sends.filter((s) => s.bounced).length;
  const complained = sends.filter((s) => s.complained).length;
  if (share(complained) > limits.complaint_pause_percent) return say(complained, "were reported as spam", limits.complaint_pause_percent);
  if (share(bounced) > limits.bounce_pause_percent) return say(bounced, "bounced", limits.bounce_pause_percent);
  return null;
}

// ---------- names ----------

export type ProspectState = { unsubscribed_at: string | null; bounced_at: string | null; complained_at: string | null; opted_in_at: string | null; replied_at: string | null };
/** Where a prospect stands, the last word first. */
export function prospectStatus(p: ProspectState, inCampaign: string | null): { label: string; tone: "neutral" | "accent" | "green" | "yellow" | "red" } {
  if (p.complained_at) return { label: "Reported as spam", tone: "red" };
  if (p.unsubscribed_at) return { label: "Unsubscribed", tone: "red" };
  if (p.bounced_at) return { label: "Bounced", tone: "red" };
  if (p.opted_in_at) return { label: "Opted in", tone: "green" };
  if (p.replied_at) return { label: "Replied", tone: "green" };
  return inCampaign ? { label: `In ${inCampaign}`, tone: "accent" } : { label: "Not contacted", tone: "neutral" };
}
/** Nothing more may be sent to them. */
export const isDone = (p: ProspectState): boolean => Boolean(p.unsubscribed_at || p.bounced_at || p.complained_at || p.opted_in_at || p.replied_at);
export const prospectName = (p: { first_name: string | null; last_name: string | null; email: string }): string => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email;
