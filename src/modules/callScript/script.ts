// Pure. The call script (Stage 72): one master script with blanks, filled in for one lead.
import { hasPrice } from "@/modules/assistant/rules";
import { firstName, safeText } from "@/modules/automation/templates";
import { dateIn } from "@/modules/automation/time";
import { addDays } from "@/modules/marketingOps/period";
import { adPair, BY_AREA, closestExample, PLAIN, type Pair } from "./lines";

// ---------- the master script ----------

/** Blanks filled from the record, then the three that fill in during the call. */
export const BLANKS = ["name", "company", "when", "opening reason", "first question", "one system", "closest example", "business type", "what the list was built for", "time one", "time two", "problem", "their number", "their words"] as const;

const part = (key: string, title: string, text: string, note?: string) => ({ key, title, text, note });
export const PARTS = [
  part("goal", "Goal", "A set day and time to walk them through a proposal."),
  part("open", "1. Open, when they took the assessment", "Hi [name], this is James Vance with VERUS Operating Partners. You took our business assessment for [company] [when]. I have your results in front of me. Do you have a few minutes?"),
  part("open_new", "1. Open, when they didn't finish the assessment", "Hi [name], this is James Vance with VERUS Operating Partners. You sent us your details for [company] [when]. Do you have a few minutes?"),
  part("open_cold", "1. Open, when you call someone from a list", "Hi [name], this is James Vance with VERUS Operating Partners. I work with [business type] owners on [what the list was built for]. Did I catch you at a bad time?", "For the Call list. What a list was built for is written on the list's own page."),
  part("bad_time", "1. If it's a bad time", "No problem. Is [time one] or [time two] better?"),
  part("reason", "1. When they say yes", "[opening reason]"),
  part("frame", "2. Frame", "I will ask a few questions about how the company runs day to day, tell you what I would fix first, and if it makes sense we will talk about a next step. Fair?"),
  part("hurts", "3. Find what hurts", "[first question]\nWalk me through one job, from the first phone call to getting paid. Where does it get stuck?\nWho handles that today? What happens when they are out?\nWhat have you already tried?", "One question on each line."),
  part("number", "4. Put a number on it", "How often does that happen in a month?\nWhat does one of those cost you, in money or hours?\nIf nothing changes, where is this in six months?", "One question on each line."),
  part("wants", "5. What they want", "If that was handled and you were not the one holding it together, what would you do with that time?"),
  part("back", "6. Say it back", "So what I am hearing is [problem], it costs you about [their number], and what you want is [their words]. Did I get that right?"),
  part("build", "7. What you would build first", "Here is what I would fix first: [one system]. We build it, we fix what is broken around it, and you run it. We have done this for [closest example]."),
  part("close", "8. Close", "The next step is simple. I put this in a proposal: what we build, how long it takes and what it costs. It starts with a deposit, then payments. I would rather walk you through it than email it cold. Does [time one] or [time two] work?"),
  part("lock", "9. Lock it in", "You will get a calendar invite from me in the next few minutes. Is this the best number and email? Is anyone else part of this decision? Bring them."),
  part("push_price", "\"How much?\"", "It depends on what we build and I do not want to guess; that is what the proposal is for. I will show you the price next to the [their number] this costs you now. [time one] or [time two]?"),
  part("push_info", "\"Send me information\"", "So I send the right thing, what would you want it to answer? I will put that in the proposal and walk you through it in 20 minutes."),
  part("push_think", "\"I need to think\"", "What part: whether it will work, the cost, or the timing?"),
  part("push_busy", "\"Too busy\"", "That is the reason to do it. The walkthrough is 20 minutes. When is your slowest hour this week?"),
  part("push_software", "\"We already have software\"", "Good, we keep what works. What is it not doing that made you take the assessment?"),
  part("push_software_new", "\"We already have software\", without an assessment", "Good, we keep what works. What is it not doing that made you reach out?"),
  part("push_software_cold", "\"We already have software\", from a list", "Good, we keep what works. What is it not doing that you still do by hand?"),
  part("push_partner", "\"I have to talk to my partner\"", "Let us put them on the walkthrough. What time works for both of you?"),
  part("push_failed", "\"We tried this and it failed\"", "What went wrong? That is the part we fix."),
  part("voicemail", "No answer: voicemail", "Hi [name], James Vance with VERUS Operating Partners. You took our assessment for [company] and I have your results. One thing stood out that I would fix first. Call or text me back at this number."),
  part("voicemail_new", "No answer: voicemail, without an assessment", "Hi [name], James Vance with VERUS Operating Partners. You sent us your details for [company] [when]. I would like to hear how things run today. Call or text me back at this number."),
  part("voicemail_cold", "No answer: voicemail, from a list", "Hi [name], James Vance with VERUS Operating Partners. I work with [business type] owners on [what the list was built for], and I have one question about how [company] handles it. Call me back at this number."),
  part("text", "No answer: text", "Hi [name], James with VERUS. Just left you a voicemail about your assessment for [company]. Is there a good time today or tomorrow for a 10 minute call?"),
  part("text_new", "No answer: text, without an assessment", "Hi [name], James with VERUS. Just left you a voicemail about [company]. Is there a good time today or tomorrow for a 10 minute call?"),
  part("text_cold", "No answer: text, from a list", "Hi [name], James Vance with VERUS. I just left you a voicemail. Is there a good time today or tomorrow for a 10 minute call?", "Only for someone who agreed to texts."),
] as const;
export type PartKey = (typeof PARTS)[number]["key"];
export type Words = Record<string, string>;
export const DEFAULT_WORDS: Words = Object.fromEntries(PARTS.map((p) => [p.key, p.text]));
const MAX = 2000;

/** The master script with the owner's changes over it. */
export const withChanges = (changes: unknown): Words => ({ ...DEFAULT_WORDS, ...Object.fromEntries(Object.entries((changes ?? {}) as Words).filter(([k, v]) => k in DEFAULT_WORDS && typeof v === "string" && v.trim())) });

/** Checks the settings form. Returns only what differs from the script in the code, or a sentence. */
export function parseWords(body: Record<string, unknown>): { ok: true; value: Words } | { ok: false; error: string } {
  const value: Words = {};
  for (const p of PARTS) {
    const text = typeof body[p.key] === "string" ? (body[p.key] as string).replace(/\r/g, "").trim() : p.text;
    if (!text) return { ok: false, error: `"${p.title}" is empty. Write something, or put the original back.` };
    if (text.length > MAX) return { ok: false, error: `"${p.title}" is too long.` };
    if (hasPrice(text)) return { ok: false, error: `Leave prices out of the script. There is one in "${p.title}".` };
    const wrong = [...text.matchAll(/\[([^\]]*)\]/g)].find((m) => !(BLANKS as readonly string[]).includes(m[1].toLowerCase()));
    if (wrong) return { ok: false, error: `"${wrong[0]}" in "${p.title}" isn't a blank COMPASS can fill in.` };
    if (text !== p.text) value[p.key] = text;
  }
  return { ok: true, value };
}

// ---------- one lead ----------

export type Facts = {
  contactName: string | null;
  company: string;
  /** When they came in, or finished the assessment. null: they never sent a form. */
  cameAt: string | null;
  /** They typed their details and never sent the form. */
  started?: boolean;
  zone: string;
  /** The zone they told us or their browser did, not ours. */
  zoneKnown: boolean;
  ownerZone: string;
  ad: string | null;
  adSetId: string | null;
  score: number | null;
  band: string | null;
  /** Lowest first. Empty: no finished assessment. */
  weakest: { name: string; score: number }[];
  assessed: boolean;
  /** What they wrote, word for word. */
  hurts: string | null;
  businessType: string | null;
  businessTypeLabel: string | null;
  teamLabel: string | null;
  /** Two open times from the booking calendar, or none. */
  times: string[];
  phone: string | null;
  email: string | null;
  /** Somebody on a list who never wrote to us: nothing may speak of a form or an assessment. */
  cold?: { list: string | null; forWhat: string | null; whyFit: string | null; place: string | null } | null;
};
export type Step = { title: string; lines: { /** When it is said. */ when?: string; say: string }[] };
export type Script = { goal: string; steps: Step[]; push: { they: string; say: string }[]; voicemail: string; text: string; lines: Pair; /** The question from their ad, when the assessment already gave the first one. */ also: string | null };

/** "SAM EXAMPLE TRUCKING" is said "Sam Example Trucking". Anything not all in capitals stays as they wrote it. */
export function properName(name: string): string {
  const clean = name.replace(/\s+/g, " ").trim();
  if (clean !== clean.toUpperCase() || !/\p{L}{4}/u.test(clean)) return clean;
  return clean.replace(/\p{L}+/gu, (w) => (w.length <= 3 && /^(LLC|INC|CO|USA|US|II|III|PLLC|LP|LLP|[^AEIOUY]+)$/.test(w) ? w : w[0] + w.slice(1).toLowerCase()));
}

/** "today", "yesterday" or "on December 28". */
export function whenWords(at: string, zone: string, now: Date): string {
  const [day, today] = [dateIn(new Date(at), zone), dateIn(now, zone)];
  if (day === today) return "today";
  if (day === addDays(today, -1)) return "yesterday";
  return `on ${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", day: "numeric" }).format(new Date(`${day}T00:00:00Z`))}`;
}

/** "tomorrow at 10:00 AM", "Monday at 2:30 PM": the way a time is said on the phone. */
export function sayTime(iso: string, zone: string, now: Date): string {
  const at = new Date(iso);
  const [day, today] = [dateIn(at, zone), dateIn(now, zone)];
  const date = new Date(`${day}T00:00:00Z`);
  const word = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...o }).format(date);
  const when = day === today ? "today" : day === addDays(today, 1) ? "tomorrow" : day < addDays(today, 7) ? word({ weekday: "long" }) : word({ weekday: "long", month: "long", day: "numeric" });
  return `${when} at ${new Intl.DateTimeFormat("en-US", { timeZone: zone, hour: "numeric", minute: "2-digit" }).format(at)}`;
}

/** What the record gives without the assistant: the weakest area first, then the ad, then a plain question. */
export function preparedLines(f: Pick<Facts, "weakest" | "ad" | "adSetId">): Pair & { system: string; also: string | null } {
  const area = f.weakest[0] ? BY_AREA[f.weakest[0].name] : undefined;
  const ad = adPair(f.adSetId, f.ad);
  return { ...(area ?? ad ?? PLAIN), also: area && ad ? ad.question : null };
}

const sentences = (s: string) => s.match(/[^.!?\n]+[.!?]*[ \t]*|\n/g) ?? [s];
/** Takes out or replaces whole sentences, so a blank we can't fill is never read out. */
const swap = (text: string, has: RegExp, by: string) => {
  let done = false;
  return sentences(text).map((s) => {
    if (!has.test(s)) return s;
    if (done || !by) return "";
    done = true;
    return `${by} `;
  }).join("").trim();
};
/** Starts a sentence with a capital when a blank opened it. */
const tidy = (s: string) => s.replace(/(^|[.!?:]\s+)([a-z])(?=\w* at \d)/g, (_, a: string, b: string) => a + b.toUpperCase()).replace(/[ \t]{2,}/g, " ").trim();

/** "HVAC" stays, "Roofing" is said "roofing", and nothing known is "business". */
const spoken = (v: string) => v.replace(/\p{L}+/gu, (w) => (w.length > 1 && w === w.toUpperCase() && w.length < 5 ? w : w.toLowerCase()));
/** What the list was built for, as the end of a sentence. Nothing written down, or a price in it: what VERUS does. */
const purpose = (v: string | null | undefined) => {
  const clean = (v ?? "").replace(/\s+/g, " ").trim().replace(/[.!?\s]+$/, "");
  return !clean || hasPrice(clean) ? "the systems and processes that keep the company running without them" : clean.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
};

export function buildScript(words: Words, f: Facts, now: Date, written: Pair | null = null): Script {
  const own = preparedLines(f);
  const lines = written ?? { reason: own.reason, question: own.question };
  const blanks: Record<string, string> = {
    name: firstName(properName(f.contactName ?? "")) ?? "there",
    company: safeText(properName(f.company)) ?? "your company",
    when: f.cameAt ? whenWords(f.cameAt, f.zone, now) : "",
    "opening reason": lines.reason, "first question": lines.question, "one system": own.system, "closest example": closestExample(f.businessType),
    "business type": spoken(f.businessTypeLabel ?? "") || "business", "what the list was built for": purpose(f.cold?.forWhat),
    "time one": f.times[0] ? sayTime(f.times[0], f.zone, now) : "", "time two": f.times[1] ? sayTime(f.times[1], f.zone, now) : "",
  };
  const fill = (key: string): string => {
    let text = words[key] ?? DEFAULT_WORDS[key];
    if (f.times.length < 2) text = swap(text, /\[time (one|two)\]/i, "What day and time works for you?");
    // They never pressed send, so nobody may say they did.
    if (f.started) text = text.replace(/\bYou sent us your details for\b/g, "You started our form for");
    if (!f.cameAt) text = swap(text, /\[when\]/i, "");
    return tidy(text.replace(/\[([^\]]+)\]/g, (whole, k: string) => blanks[k.toLowerCase()] ?? whole));
  };
  const asked = (key: string) => fill(key).split("\n").filter((l) => l.trim()).map((say) => ({ say }));
  const one = (key: PartKey) => (f.cold ? `${key}_cold` : f.assessed ? key : `${key}_new`);
  const step = (title: string, ...l: Step["lines"]): Step => ({ title, lines: l });
  const hurts = asked("hurts");
  if (own.also && !hurts.some((l) => l.say === own.also)) hurts.splice(1, 0, { when: "From the ad they clicked", say: own.also } as Step["lines"][number]);
  return {
    goal: fill("goal"),
    steps: [
      step("Open", { say: fill(one("open")) }, { when: "If it's a bad time", say: fill("bad_time") }, { when: f.cold ? "If they have a minute" : "When they say yes", say: fill("reason") }),
      step("Frame", ...asked("frame")),
      step("Find what hurts", ...hurts),
      step("Put a number on it", ...asked("number")),
      step("What they want", ...asked("wants")),
      step("Say it back", ...asked("back")),
      step("What you would build first", ...asked("build")),
      step("Close", ...asked("close")),
      step("Lock it in", ...asked("lock")),
    ],
    push: [["How much?", "push_price"], ["Send me information", "push_info"], ["I need to think", "push_think"], ["Too busy", "push_busy"], ["We already have software", one("push_software")], ["I have to talk to my partner", "push_partner"], ["We tried this and it failed", "push_failed"]].map(([they, key]) => ({ they, say: fill(key) })),
    voicemail: fill(one("voicemail")),
    text: fill(one("text")),
    lines,
    also: own.also,
  };
}

// ---------- what is typed in during the call ----------

export type Sheet = { hurts: string; number: string; wants: string; deciders: string };
export const EMPTY_SHEET: Sheet = { hurts: "", number: "", wants: "", deciders: "" };
export const SHEET_FIELDS: { key: keyof Sheet; label: string; hint: string }[] = [
  { key: "hurts", label: "What hurts", hint: "In their words. Fills in step 6." },
  { key: "number", label: "Their number", hint: "What it costs them, in money or hours." },
  { key: "wants", label: "What they want", hint: "In their words." },
  { key: "deciders", label: "Who else decides", hint: "Bring them to the walkthrough." },
];
export function parseSheet(body: Record<string, unknown>): { ok: true; value: Sheet } | { ok: false; error: string } {
  const value = { ...EMPTY_SHEET };
  for (const { key, label } of SHEET_FIELDS) {
    value[key] = typeof body[key] === "string" ? (body[key] as string).trim() : "";
    if (value[key].length > 1000) return { ok: false, error: `"${label}" is too long. Keep it to 1,000 characters.` };
  }
  return { ok: true, value };
}
/** Splits a line at the three blanks the call fills in. */
export const liveParts = (say: string, sheet: Sheet): { text: string; blank?: string }[] =>
  say.split(/(\[(?:problem|their number|their words)\])/i).filter(Boolean).map((p) => {
    const key = ({ "[problem]": "hurts", "[their number]": "number", "[their words]": "wants" } as const)[p.toLowerCase() as "[problem]"];
    return key ? (sheet[key] ? { text: sheet[key].replace(/[.!?\s]+$/, "") } : { text: p.slice(1, -1), blank: key }) : { text: p };
  });

// ---------- after the call ----------

export type Outcome = "booked" | "call_back" | "no_answer" | "not_a_fit" | "do_not_call";
export const OUTCOME_WORDS: Record<Outcome, string> = { booked: "Walkthrough booked", call_back: "Call back", no_answer: "No answer", not_a_fit: "Not a fit", do_not_call: "Do not call" };
export const TRIES = 3;
/** Tries since the last time something came of a call, newest first in `calls`. `days`: on how many different days. */
export function countTries(calls: { outcome: Outcome | null; outcome_at: string | null }[], zone: string): { tries: number; days: number } {
  const settled = calls.filter((c) => c.outcome && c.outcome_at).sort((a, b) => b.outcome_at!.localeCompare(a.outcome_at!));
  const end = settled.findIndex((c) => c.outcome !== "no_answer");
  const tries = end === -1 ? settled : settled.slice(0, end);
  return { tries: tries.length, days: new Set(tries.map((c) => dateIn(new Date(c.outcome_at!), zone))).size };
}
