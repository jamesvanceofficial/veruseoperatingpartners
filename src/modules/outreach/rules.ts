// Pure, and safe in the browser. The rules of Marketing > Outreach: who may be
// a prospect, what an email says, when one may go out, and when a campaign
// must stop. No DB access.
import { isFederalHoliday } from "@/modules/automation/holidays";
import { firstName, safeText } from "@/modules/automation/templates";
import { dateIn, zonedParts } from "@/modules/automation/time";
import { SITE_ADDRESS } from "@/modules/marketing/positioning";
import { formatPhone, PHONE_PROBLEMS, readPhone, type PhoneProblem } from "@/shared/phone";
import type { RawProspect } from "./csv";

// ---------- who may be a prospect ----------

export type ProspectInput = {
  /** Empty: none was given. */
  email: string;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  company: string | null;
  /** In the one clean form, "+16624757196". */
  phone: string | null;
  /** What was given instead of a real number. */
  bad_phone: { given: string; why: PhoneProblem } | null;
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
  const phone = readPhone(raw.phone);
  const count = String(raw.employee_count ?? "").replace(/[,\s]/g, "");
  return {
    email: String(raw.email ?? "").trim().toLowerCase().replace(/^mailto:/, "").slice(0, 300),
    first_name: clean(raw.first_name, 80) ?? full?.split(" ")[0] ?? null,
    last_name: clean(raw.last_name, 80) ?? (full?.split(" ").slice(1).join(" ") || null),
    title: clean(raw.title, 160),
    company: clean(raw.company, 160),
    phone: phone?.phone ?? null,
    bad_phone: phone?.problem ? { given: clean(raw.phone, 60) ?? "", why: phone.problem } : null,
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
    extra: { ...(phone?.extension ? { Extension: phone.extension } : {}), ...raw.extra },
  };
}

export const REMOVED_LABELS = {
  no_contact: "No phone number or email",
  ...PHONE_PROBLEMS,
  bad_format: "Not a real email address",
  role_address: "Shared address, like info@ or sales@",
  no_mail_server: "Their domain has no mail server",
  duplicate: "Twice in this file",
  prospect: "Already a prospect",
  stopped: "On the stop list",
  email_bounced: "Emails to their address bounced",
  do_not_call: "Marked do not call",
  disqualified: "Marked as not a fit before",
  client: "Already a client",
  lead: "Already a lead",
  contact: "Already a contact",
} as const;
export type RemovedReason = keyof typeof REMOVED_LABELS;

/** What the database says about one person who comes in (fn_outreach_match): by their address, and by their number. */
export type Match = { email_why: RemovedReason | "bounced" | null; phone_why: RemovedReason | null; do_not_call: boolean; /** The prospect with this address. */ email_id: string | null; /** The prospect with this number. */ phone_id: string | null };
export const NO_MATCH: Match = { email_why: null, phone_why: null, do_not_call: false, email_id: null, phone_id: null };

/** `id`: who they are already. `clash`: somebody else who has their number too, in COMPASS or earlier in the same file. */
export type Kept = { person: ProspectInput; id: string | null; clash: string | Kept | null };
export type Removed = { email: string; phone?: string | null; name: string; reason: RemovedReason };
/** `rows[i]` is where row i ended up: one of `kept`, or null when it was refused. `unused`: a number or address that wasn't real, on somebody who stayed. */
export type Sorted = { kept: Kept[]; rows: (Kept | null)[]; removed: Removed[]; unused: { name: string; given: string; why: RemovedReason }[] };

/** What `from` knows and `to` doesn't. Nothing that is filled in is replaced. */
function fillBlanks(to: ProspectInput, from: ProspectInput): void {
  const { email, extra, ...rest } = from;
  to.email ||= email;
  for (const [k, v] of Object.entries(rest)) (to as Record<string, unknown>)[k] ??= v;
  to.extra = { ...extra, ...(from.phone && from.phone !== to.phone ? { "Another phone number": formatPhone(from.phone) } : {}), ...(email && email !== to.email ? { "Another email": email } : {}), ...to.extra };
}

/** Who stays and who goes. Somebody needs a phone number or an email address. `matches` has one answer for each row; `noMail` the domains with no mail server. */
export function sortProspects(rows: ProspectInput[], matches: Match[], noMail: Set<string>): Sorted {
  const out: Sorted = { kept: [], rows: [], removed: [], unused: [] };
  const seen = new Set<Kept>();
  const byEmail = new Map<string, Kept>();
  const byId = new Map<string, Kept>();
  const byPhone = new Map<string, Kept[]>();
  const sortOne = (p: ProspectInput, m: Match): Kept | RemovedReason => {
    if (!p.email && !p.phone && !p.bad_phone) return "no_contact";
    if (m.email_why && m.email_why !== "prospect" && m.email_why !== "bounced") return m.email_why;
    const badEmail: RemovedReason | null = !p.email ? null : !isEmailAddress(p.email) ? "bad_format" : m.email_why === "bounced" ? "email_bounced" : m.email_id ? null : isRoleAddress(p.email) ? "role_address" : noMail.has(domainOf(p.email)) ? "no_mail_server" : null;
    const email = badEmail ? "" : p.email;
    if (!email && !p.phone) return badEmail === "email_bounced" ? "stopped" : (badEmail ?? p.bad_phone!.why);
    if (m.phone_why && !m.email_id) return m.phone_why;
    if (!email && m.do_not_call) return "do_not_call";

    const name = [p.first_name, p.last_name].filter(Boolean).join(" ");
    const extra = { ...p.extra };
    if (badEmail) {
      out.unused.push({ name, given: p.email, why: badEmail });
      extra["Email not used"] = p.email;
    }
    if (p.bad_phone) {
      out.unused.push({ name, ...p.bad_phone });
      extra["Phone number not used"] = p.bad_phone.given;
    }
    const person: ProspectInput = { ...p, email, extra };

    const id = m.email_id ?? m.phone_id;
    const sharing = p.phone ? (byPhone.get(p.phone) ?? []) : [];
    const twice = (email && byEmail.get(email)) || (id && byId.get(id)) || (!m.email_id && sharing[0]) || null;
    if (twice) {
      fillBlanks(twice.person, person);
      twice.id ??= id;
      return twice;
    }
    return { person, id, clash: m.phone_id && m.phone_id !== id ? m.phone_id : (sharing.find((k) => k.id === null || k.id !== id) ?? null) };
  };
  rows.forEach((p, i) => {
    const got = sortOne(p, matches[i] ?? NO_MATCH);
    const refused = typeof got === "string" ? got : seen.has(got) ? "duplicate" : null;
    if (refused) out.removed.push({ email: p.email, phone: p.phone, name: [p.first_name, p.last_name].filter(Boolean).join(" "), reason: refused });
    out.rows.push(typeof got === "string" ? null : got);
    if (typeof got === "string") return;
    if (!refused) {
      out.kept.push(got);
      seen.add(got);
    }
    if (got.person.email) byEmail.set(got.person.email, got);
    if (got.id) byId.set(got.id, got);
    if (got.person.phone && !byPhone.get(got.person.phone)?.includes(got)) byPhone.set(got.person.phone, [...(byPhone.get(got.person.phone) ?? []), got]);
  });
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

export type ProspectState = { not_a_fit_at?: string | null; unsubscribed_at: string | null; bounced_at: string | null; complained_at: string | null; opted_in_at: string | null; replied_at: string | null };
/** Where a prospect stands, the last word first. */
export function prospectStatus(p: ProspectState, inCampaign: string | null): { label: string; tone: "neutral" | "accent" | "green" | "yellow" | "red" } {
  if (p.complained_at) return { label: "Reported as spam", tone: "red" };
  if (p.not_a_fit_at) return { label: "Not a fit", tone: "red" };
  if (p.unsubscribed_at) return { label: "Unsubscribed", tone: "red" };
  if (p.bounced_at) return { label: "Bounced", tone: "red" };
  if (p.opted_in_at) return { label: "Opted in", tone: "green" };
  if (p.replied_at) return { label: "Replied", tone: "green" };
  return inCampaign ? { label: `In ${inCampaign}`, tone: "accent" } : { label: "Not contacted", tone: "neutral" };
}
/** Nothing more may be sent to them. */
export const isDone = (p: ProspectState): boolean => Boolean(p.not_a_fit_at || p.unsubscribed_at || p.bounced_at || p.complained_at || p.opted_in_at || p.replied_at);
export const prospectName = (p: { first_name: string | null; last_name: string | null; email: string | null; company?: string | null; phone?: string | null }): string => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || p.company || formatPhone(p.phone ?? "");
