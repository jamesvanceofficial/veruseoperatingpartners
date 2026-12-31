// Pure, no DB access. Stage 67: what the assistant may say, when it may write,
// and when it steps aside. The model is asked to follow these; this file makes sure.
import { dateIn, zonedParts } from "@/modules/automation/time";

export type Channel = "web" | "email" | "text";
export type Status = "active" | "booked" | "needs_you" | "stopped";
export type Sender = "assistant" | "owner" | "lead" | "note";

export const CHANNEL_LABELS: Record<Channel, string> = { web: "Website chat", email: "Email", text: "Text" };
export const STATUS_LABELS: Record<Status, string> = { active: "Active", booked: "Booked", needs_you: "Needs you", stopped: "Stopped" };

export const STATUS_TONE: Record<Status, "accent" | "green" | "yellow" | "neutral"> = { active: "accent", booked: "green", needs_you: "yellow", stopped: "neutral" };

export const fill = (line: string, values: { name: string; first?: string | null }): string =>
  line.replaceAll("{name}", values.name).replaceAll("Hi {first},", values.first ? `Hi ${values.first},` : "Hi,").replaceAll("{first}", values.first ?? "there");

// ---------- stops ----------

export type StopRequest = { text: boolean; email: boolean };

const KEYWORD = /^\s*(stop|stopall|stop all|unsubscribe|end|quit|cancel|revoke|optout|opt out)\s*[.!]*\s*$/i;
const STOP_PHRASE = /\b(unsubscribe|opt(?:ed|ing)?[ -]?out|take me off|remove me from|(?:stop|quit|don'?t|do not|no more)\s+(?:\w+\s+){0,2}?(?:text(?:s|ing)?|e-?mail(?:s|ing)?|messag(?:e|es|ing)|contact(?:ing)?|call(?:s|ing)?|writing)(?:\s+me)?)\b/i;
const NOT_A_STOP = /\b(don'?t|do not)\s+(?:\w+\s+){0,2}?(?:get|have|use|send|answer|return)\b/i;

/**
 * Whether a message asks us to stop writing, and on what. Words alone ("STOP")
 * mean the channel they came in on; "stop texting me" typed in the web chat means texts.
 */
export function stopRequest(body: string, channel: Channel): StopRequest | null {
  const keyword = KEYWORD.test(body) && !(channel === "web" && /^\s*(cancel|end|quit)/i.test(body));
  if (!keyword && (!STOP_PHRASE.test(body) || (NOT_A_STOP.test(body) && !/\bme\b/i.test(body)))) return null;
  // "We don't call back fast enough" is their problem, not a request to us.
  if (!keyword && !/\b(me|unsubscribe|opt(?:ed|ing)?[ -]?out|no more|stop|quit)\b/i.test(body)) return null;
  if (!keyword && /\b(customers?|clients?|leads?|staff|team|employees)\b/i.test(body) && !/\bme\b/i.test(body)) return null;
  const [text, email] = [/\btext/i.test(body), /\be-?mail/i.test(body)];
  if (text || email) return { text, email };
  return channel === "text" ? { text: true, email: false } : channel === "email" ? { text: false, email: true } : { text: true, email: true };
}

export type TextKeyword = "STOP" | "START" | "HELP" | null;
/** Twilio names it when its own opt-out handling saw it; otherwise the carriers' standard words. */
export function textKeyword(body: string, optOutType?: string | null): TextKeyword {
  if (optOutType === "STOP" || optOutType === "START" || optOutType === "HELP") return optOutType;
  if (KEYWORD.test(body)) return "STOP";
  if (/^\s*(start|unstop)\s*[.!]*\s*$/i.test(body)) return "START";
  if (/^\s*(help|info)\s*[.!]*\s*$/i.test(body)) return "HELP";
  return null;
}

// ---------- hand-off ----------

const SERIOUS = /\b(lawyers?|attorneys?|lawsuits?|legal action|su(?:e|ing) you|refunds?|chargebacks?|overcharged|(?:my|your|the|our) (?:invoice|bill|contract|agreement) (?:with (?:you|verus)|is|was|says|from you)|cancel (?:my|our) (?:contract|agreement|subscription|service)|billing (?:question|issue|problem|matter))\b/i;
const UPSET = /\b(ridiculous|scam(?:mers?)?|this is (?:awful|terrible|useless)|you(?:'re| are) (?:useless|terrible|a joke)|waste of (?:my )?time|fed up with you|pissed|angry with you|bullshit|fuck\w*)\b/i;
const A_PERSON = /\b(?:speak|talk|chat)\s+(?:to|with)\s+(?:a|an|some)?\s*(?:real |actual |live )?(?:human|person|someone|somebody|representative)\b/i;
const ASKS_JAMES = /\b(?:(?:speak|talk|chat)\s+(?:to|with)|get me|put me through to|(?:have|ask|tell|get)\s+)\s*james\b/i;
const ABOUT_A_TIME = /\d|\b(book|schedul\w*|appointment|calendar|times?|monday|tuesday|wednesday|thursday|friday|today|tomorrow|morning|afternoon|next week|set up)\b/i;

/** The clear cases, decided before the model is asked. It can hand over by itself for the rest. */
export function handOffReason(body: string, extraWords = ""): string | null {
  if (SERIOUS.test(body)) return "A legal, billing or contract matter";
  if (A_PERSON.test(body)) return "They asked for a person";
  if (ASKS_JAMES.test(body) && !ABOUT_A_TIME.test(body)) return "They asked for James";
  if (UPSET.test(body)) return "They sound upset";
  const word = extraWords.split(/[,\n]/).map((w) => w.trim().toLowerCase()).find((w) => w && body.toLowerCase().includes(w));
  return word ? `They wrote "${word}"` : null;
}

// ---------- what a reply may say ----------

export const PRICE_LINE = "Pricing is covered on the call with James, because it depends on what you want built.";
export const NOT_SURE_LINE = "I don't want to guess at that. James can answer it on the call.";
export const identityLine = (name: string) => `I'm ${name}, an AI assistant working with James at VERUS Operating Partners. I'm not a person.`;

const ASKS_IDENTITY = /\b(are (?:you|u) (?:an? )?(?:real|human|person|bot|robot|ai|machine|james)|is this (?:an? )?(?:real|human|person|bot|robot|ai|james|automated|computer)|(?:real|actual) (?:person|human)|am i (?:talking|speaking|chatting|texting) (?:to|with) (?:an? )?(?:real|human|person|bot|robot|ai|james|computer)|who(?: am i| is this|'s this| are you))\b/i;
export const asksIdentity = (body: string): boolean => ASKS_IDENTITY.test(body);

const PRICE = /[$€£]\s?\d|\b\d[\d,.]*\s?(?:k|grand|dollars?|usd|bucks)\b|\b(?:hundred|thousand|million)\s+(?:dollars?|bucks)\b|\b\d[\d,.]*\s?(?:\/|per|a)\s?(?:mo|month|hour|hr|seat|user|year)\b/i;
const CLAIMS_JAMES = /\b(?:i am|i'm|this is|it's|my name is)\s+james\b(?!['’]s)/i;
const CLAIMS_HUMAN = /\b(?:i am|i'm)\s+(?:not (?:an? )?(?:ai|bot|robot|machine)|(?:an? )?(?:real |actual )?(?:human|person)\b)/i;
const TIMELINE = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve|a few|couple of|several)(?:\s?(?:-|to|or)\s?(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twelve))?[\s-](?:business )?(?:weeks?|months?)\b/gi;

const digits = (s: string): string[] => s.match(/\d+/g) ?? [];
const sentences = (s: string): string[] => s.match(/[^.!?\n]+(?:[.!?](?!\s|$)[^.!?\n]*)*[.!?]*(?:\s+|$)|\n+/g) ?? [s];

export type GuardInput = { name: string; /** What they just wrote. */ asked: string; /** Everything a figure may come from: the knowledge, their record, the conversation, tool answers. */ sources: string };

/**
 * The last check on every reply the model writes. A sentence with a price, or a
 * figure or time span that is in none of the sources, is taken out; a claim to be James
 * or a person is replaced.
 */
export function guardReply(reply: string, { name, asked, sources }: GuardInput): string {
  const known = new Set(digits(sources));
  const source = sources.toLowerCase();
  let [priced, dropped] = [false, false];
  const kept = sentences(reply.replace(/\*\*|__|^#+\s*/gm, "").replace(/\s*—\s*/g, ", ")).filter((s) => {
    if (PRICE.test(s)) return !(priced = true);
    if (CLAIMS_JAMES.test(s) || CLAIMS_HUMAN.test(s)) return false;
    const invented = digits(s).some((d) => (d.length > 1 || /%/.test(s)) && !known.has(d)) || (s.match(TIMELINE) ?? []).some((t) => !source.includes(t.toLowerCase()));
    return invented ? !(dropped = true) : true;
  });
  let text = kept.join("").trim();
  if (priced) text = [PRICE_LINE, text].filter(Boolean).join(" ");
  if (asksIdentity(asked) && !/\bAI\b/.test(text)) text = [identityLine(name), text].filter(Boolean).join(" ");
  if (!text || (dropped && text.length < 25)) text = [text, NOT_SURE_LINE].filter(Boolean).join(" ");
  return text;
}

// ---------- when ----------

export const TEXT_FROM = 8;
export const TEXT_UNTIL = 21;
const inHours = (at: Date, zone: string) => {
  const { hour } = zonedParts(at, zone);
  return hour >= TEXT_FROM && hour < TEXT_UNTIL;
};
/** Without a known time zone it must be fine from coast to coast. */
export const mayTextNow = (zone: string | null | undefined, at: Date = new Date()): boolean => (zone ? [zone] : ["America/New_York", "America/Los_Angeles"]).every((z) => inHours(at, z));

export type Sequence = { start: string; days: number[]; on: boolean };

/** The days the existing follow-up emails own, in the owner's time zone. One not sent yet may still go out the day after. */
export function sequenceDays({ start, days, on }: Sequence, sent: number[], zone: string): Set<string> {
  const at = (n: number) => dateIn(new Date(Date.parse(start) + n * 86_400_000), zone);
  return new Set(on ? days.flatMap((d, i) => (sent.includes(i + 1) ? [at(d)] : [at(d), at(d + 1)])) : []);
}

/**
 * Which follow-up email is due today (1, 2, 3...), or null. One that falls on a
 * day of the existing sequence waits for the next free day.
 */
export function followUpDue(p: { start: string; days: number[]; max: number; sentCount: number; lastSentAt: string | null; taken: Set<string>; zone: string; now: Date }): number | null {
  const n = p.sentCount;
  if (n >= Math.min(p.max, p.days.length)) return null;
  const today = dateIn(p.now, p.zone);
  const due = Date.parse(p.start) + p.days[n] * 86_400_000;
  // More than five days late means the assistant was off: it starts from now on, never with a backlog.
  if (p.now.getTime() < due || p.now.getTime() > due + 5 * 86_400_000) return null;
  if (p.taken.has(today) || (p.lastSentAt && dateIn(new Date(p.lastSentAt), p.zone) === today)) return null;
  const { hour } = zonedParts(p.now, p.zone);
  return hour >= 9 && hour < 18 ? n + 1 : null;
}
