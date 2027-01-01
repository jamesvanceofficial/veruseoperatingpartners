// Pure. What Twilio is told to do on a call (Stage 70), and who said which line.

export type Step = "owner" | "connect" | "answered" | "take" | "taken" | "dialed" | "status" | "recorded" | "words";
export const NOTICE = "Hello. This call may be recorded.";

const escape = (v: string) => v.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const respond = (...verbs: string[]): string => `<?xml version="1.0" encoding="UTF-8"?><Response>${verbs.join("")}</Response>`;
const say = (words: string) => `<Say>${escape(words)}</Say>`;

export type CallOptions = { /** The signed address for one step of this call. */ url: (step: Step) => string; record: boolean; notice: boolean };

const words = (o: CallOptions) => (o.record ? `<Start><Transcription statusCallbackUrl="${escape(o.url("words"))}" track="both_tracks"/></Start>` : "");
function dial(o: CallOptions, to: string, onAnswer: Step, callerId: string | null): string {
  const recording = o.record ? ` record="record-from-answer-dual" recordingStatusCallback="${escape(o.url("recorded"))}"` : "";
  return `<Dial answerOnBridge="true" timeout="30" action="${escape(o.url("dialed"))}"${callerId ? ` callerId="${escape(callerId)}"` : ""}${recording}><Number url="${escape(o.url(onAnswer))}">${escape(to)}</Number></Dial>`;
}

/** The owner's phone was answered. A key press proves it was a person and not voicemail. */
export const askOwner = (o: CallOptions, business: string): string => respond(`<Gather numDigits="1" timeout="10" action="${escape(o.url("connect"))}">${say(`COMPASS here. Press any key to call ${business}.`)}</Gather>`, say("No key was pressed. Goodbye."), "<Hangup/>");
export const connectLead = (o: CallOptions, lead: string, from: string): string => respond(words(o), dial(o, lead, "answered", from));
/** Heard by the lead alone, before the two are connected. */
export const noticeToLead = (o: Pick<CallOptions, "record" | "notice">): string => (o.record && o.notice ? respond(say(NOTICE)) : respond());

/** Somebody phoned the Twilio number: the notice first, then the owner's phone rings. */
export const ringOwner = (o: CallOptions, owner: string): string => respond(o.record && o.notice ? say(NOTICE) : "", words(o), dial(o, owner, "take", null));
export const askToTake = (o: Pick<CallOptions, "url">, who: string): string => respond(`<Gather numDigits="1" timeout="10" action="${escape(o.url("taken"))}">${say(`Call from ${who}. Press any key to take it.`)}</Gather>`, "<Hangup/>");
export const sorry = (): string => respond(say("James can't come to the phone right now. Your call has been noted. Goodbye."), "<Hangup/>");

export type Line = { track: "inbound_track" | "outbound_track"; sequence: number; said_at: string; body: string };
/** The inbound track is whoever's phone Twilio's own leg belongs to: the owner on a call we start, the caller on one that comes in. */
export function joinLines(lines: Line[], direction: "in" | "out", them: string): string {
  const inbound = direction === "out" ? "James" : them;
  const outbound = direction === "out" ? them : "James";
  return [...lines].sort((a, b) => a.said_at.localeCompare(b.said_at) || a.sequence - b.sequence).map((l) => `${l.track === "inbound_track" ? inbound : outbound}: ${l.body}`).join("\n");
}

export type CallStatus = "starting" | "ringing" | "in_progress" | "completed" | "no_answer" | "busy" | "failed" | "cancelled";
/** Twilio's word for how a call ended, in ours. */
export const endStatus = (twilio: string | undefined): CallStatus => (twilio === "completed" || twilio === "answered" ? "completed" : twilio === "busy" ? "busy" : twilio === "no-answer" ? "no_answer" : twilio === "canceled" ? "cancelled" : "failed");
export const STATUS_WORDS: Record<CallStatus, string> = { starting: "Starting", ringing: "Ringing", in_progress: "On the phone", completed: "Talked", no_answer: "No answer", busy: "Line was busy", failed: "Didn't connect", cancelled: "Not connected" };
export const lengthWords = (seconds: number | null): string | null => (seconds === null ? null : seconds < 60 ? `${seconds} sec` : `${Math.floor(seconds / 60)} min ${seconds % 60} sec`);

/** "(305) 555-0148" from ten digits. */
export const showPhone = (key: string): string => (key.length === 10 ? `(${key.slice(0, 3)}) ${key.slice(3, 6)}-${key.slice(6)}` : key);
