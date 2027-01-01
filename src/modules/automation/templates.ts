// What every automated email says, and how it is laid out. No DB access.
// Copy rules: plain and short, no prices (except what a client owes, in the
// payment emails of Stage 60), nothing promised that VERUS
// doesn't control, and the client decides what gets built.
import { formatPhone } from "@/shared/phone";
import { RESULTS_CALL_LABEL, RESULTS_CALL_NOTE } from "@/modules/assessments/freeAssessment";
import { SITE_ADDRESS } from "@/modules/marketing/positioning";
import { formatLongDate, formatMoney } from "@/shared/format";
import { formatCallTime, formatClock } from "./time";

export type EmailContent = {
  subject: string;
  /** Paragraphs; an array is a numbered list. */
  body: (string | string[])[];
  /** Label and value lines, for the notices VERUS sends itself. */
  facts?: [string, string][];
  button?: { label: string; url: string };
  /** Two or more equal choices, one under the other. */
  choices?: { label: string; url: string }[];
  /** Plain links under the button. */
  links?: { label: string; url: string }[];
  after?: string[];
  /** Who signs it, when it isn't James (Stage 67). */
  signature?: string;
};

/** Typed into a public form, then emailed from our domain: anything that isn't plainly a name is left out. */
export function firstName(fullName: string): string | null {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}][\p{L}'’-]{0,29}$/u.test(first) ? first : null;
}

export function safeText(value: string, max = 80): string | null {
  const v = value.replace(/\s+/g, " ").trim();
  return !v || v.length > max || /https?:|www\.|[<>@/\\]|\.(com|net|org|io|ru|xyz|info|biz)\b/i.test(v) ? null : v;
}

const greeting = (name: string) => (firstName(name) ? `Hi ${firstName(name)},` : "Hi,");
const PICK = "Pick a call time";
const REPLY = "Would you rather write? Just reply to this email. It comes straight to me.";

export function instantReply(p: { name: string; company: string; bookUrl: string }): EmailContent {
  const first = firstName(p.name);
  const company = safeText(p.company);
  return {
    subject: first ? `Thank you, ${first}. Pick a time for your call` : "Thank you. Pick a time for your call",
    body: [
      greeting(p.name),
      `Thank you for writing to VERUS${company ? ` about ${company}` : ""}.`,
      "The next step is a 30-minute call. You tell me how the company runs today and what is slowing it down. I tell you what we'd build first.",
    ],
    button: { label: PICK, url: p.bookUrl },
    after: [REPLY],
  };
}

/** Stage 53 — short: the score, the three weakest areas with what we'd fix first, and the results-call button. */
export function scanResult(p: { name: string; company: string; score: number; band: string | null; weakest: { name: string; score: number; fix: string }[]; bookUrl: string }): EmailContent {
  const company = safeText(p.company);
  return {
    subject: `Your free assessment result: ${p.score} out of 100`,
    body: [
      greeting(p.name),
      `Thank you for taking the free assessment. ${company ?? "Your company"} scored ${p.score} out of 100${p.band ? `. That puts you in the ${p.band} band` : ""}.`,
      "Your three weakest areas, and what we would fix first:",
      p.weakest.map((w) => `${w.name} (${w.score.toFixed(1)} out of 10). ${w.fix}`),
      RESULTS_CALL_NOTE,
    ],
    button: { label: RESULTS_CALL_LABEL, url: p.bookUrl },
    after: [REPLY],
  };
}

/** Stage 67: an unfinished free assessment. The link opens it with their answers in place. */
export function pickUp(step: 1 | 2, p: { name: string; done: number; url: string }): EmailContent {
  const left = Math.max(1, 20 - p.done);
  return {
    subject: step === 1 ? "Pick up where you left off" : "Your free assessment is still open",
    body: [
      greeting(p.name),
      `You answered ${p.done} of the 20 questions in the free assessment. Your answers are saved.`,
      `${left === 1 ? "One question is" : `${left} questions are`} left. Then you get your score and your three weakest areas, with what we would fix first.`,
    ],
    button: { label: "Finish your assessment", url: p.url },
    after: [REPLY],
  };
}

/** The three emails to a lead who hasn't booked. */
export function followUp(step: 1 | 2 | 3, p: { name: string; company: string; origin: string; bookUrl: string }): EmailContent {
  const first = firstName(p.name);
  const company = safeText(p.company);
  const came = p.origin === "quick_scan" ? "took the free assessment" : "wrote to us";
  if (step === 1) {
    return {
      subject: first ? `${first}, do you still want that call?` : "Do you still want that call?",
      body: [greeting(p.name), `You ${came}, and you haven't picked a call time yet. It takes about a minute.`, "Choose any open time that suits you. You can move it later if you need to."],
      button: { label: PICK, url: p.bookUrl },
      after: [REPLY],
    };
  }
  if (step === 2) {
    return {
      subject: "What we'd cover in 30 minutes",
      body: [
        greeting(p.name),
        "Here is what the call is for:",
        [`How ${company ?? "your company"} runs today, and where it waits on you.`, "What is slowing it down the most.", "What we'd build first, and whether we're a fit."],
        "If we aren't a fit, I'll say so on the call.",
      ],
      button: { label: PICK, url: p.bookUrl },
    };
  }
  return {
    subject: "My last note about your call",
    body: [greeting(p.name), "This is the last reminder I'll send about a call.", `If now isn't the time, that's fine. If ${company ?? "the company"} still depends on you for everything, the button below stays open.`],
    button: { label: PICK, url: p.bookUrl },
    after: [REPLY],
  };
}

type Call = { name: string; startsAt: string; timeZone: string; phone: string | null; manageUrl: string };

const callingYou = (phone: string | null) =>
  phone ? `I'll call you at ${phone}. If you'd rather use video or a different number, reply to this email.` : "Reply to this email with the best number to call, or ask for video if you prefer it.";
const manageLinks = (url: string) => [
  { label: "Reschedule", url: `${url}?do=reschedule` },
  { label: "Cancel", url: `${url}?do=cancel` },
];

export function callConfirmed(p: Call & { moved: boolean }): EmailContent {
  return {
    subject: `${p.moved ? "Your call has moved" : "Your call is booked"}: ${formatCallTime(p.startsAt, p.timeZone)}`,
    body: [
      greeting(p.name),
      `${p.moved ? "Your call with VERUS is now on" : "Your call with VERUS is booked for"} ${formatCallTime(p.startsAt, p.timeZone)}. It takes about 30 minutes.`,
      callingYou(p.phone),
      "The calendar invite is attached.",
    ],
    links: manageLinks(p.manageUrl),
  };
}

export function callCancelled(p: { name: string; startsAt: string; timeZone: string; bookUrl: string }): EmailContent {
  return {
    subject: "Your call is cancelled",
    body: [greeting(p.name), `Your call on ${formatCallTime(p.startsAt, p.timeZone)} is cancelled, and the time is free again.`, "If you want a different time, pick one here."],
    button: { label: PICK, url: p.bookUrl },
  };
}

export function callReminder(p: Call & { hours: number }): EmailContent {
  const when = p.hours === 1 ? "in 1 hour" : `in ${p.hours} hours`;
  return {
    subject: `Reminder: your call is ${when}`,
    body: [greeting(p.name), `We're set to talk ${formatCallTime(p.startsAt, p.timeZone)}.`, callingYou(p.phone)],
    links: manageLinks(p.manageUrl),
  };
}

/** `day` says when the call was, as of the day this goes out: "yesterday", "today" or "on Monday, January 4". */
export function missedCall(p: { name: string; bookUrl: string; day: string }): EmailContent {
  return {
    subject: "We missed each other. Pick a new time?",
    body: [greeting(p.name), `We didn't get to talk ${p.day}. If you still want the call, pick a new time and we'll start fresh.`],
    button: { label: "Pick a new time", url: p.bookUrl },
    after: ["If we did talk, ignore this one."],
  };
}

type StaffCall = { name: string; company: string; email: string; phone: string | null; startsAt: string; timeZone: string; meetingUrl: string };

export function staffCallNotice(what: "booked" | "moved" | "cancelled", p: StaffCall): EmailContent {
  return {
    subject: `Call ${what}: ${p.name}, ${p.company}, ${formatCallTime(p.startsAt, p.timeZone)}`,
    body: [
      `${p.name} from ${p.company} ${what === "booked" ? "booked a call for" : what === "moved" ? "moved their call to" : "cancelled their call on"} ${formatCallTime(p.startsAt, p.timeZone)}.`,
      `Phone: ${p.phone ? formatPhone(p.phone) : "not given"}. Email: ${p.email}.`,
      ...(what === "cancelled" ? [] : ["After the call you'll get an email asking if it happened."]),
    ],
    links: [{ label: "Open the meeting in COMPASS", url: p.meetingUrl }],
  };
}

export function staffCallSoon(p: StaffCall & { hours: number }): EmailContent {
  return {
    subject: `Call ${p.hours === 1 ? "in 1 hour" : `in ${p.hours} hours`}: ${p.name}, ${p.company}`,
    body: [`${formatClock(p.startsAt, p.timeZone)}: ${p.name}, ${p.company}, ${p.phone ? formatPhone(p.phone) : p.email}.`],
  };
}

export function staffCallQuestion(p: StaffCall & { answerUrl: string }): EmailContent {
  return {
    subject: `${p.name}, ${p.company} — did the call happen?`,
    body: [`Your call with ${p.name} from ${p.company} was set for ${formatCallTime(p.startsAt, p.timeZone)}.`, "No-show sends them an email offering a new time. If you don't answer, the call counts as held and they get nothing."],
    choices: [
      { label: "Call happened", url: `${p.answerUrl}?call=happened` },
      { label: "No-show", url: `${p.answerUrl}?call=no-show` },
    ],
    links: [{ label: "Open the meeting in COMPASS", url: p.meetingUrl }],
  };
}

/** Stage 62 — someone turned away before now says they own or run the business. The facts come first, like in every lead alert. */
export function staffLeadReview(p: { company: string; why: string; facts: [string, string][]; url: string }): EmailContent {
  return {
    subject: `Needs your review: ${p.company}`,
    body: ["A lead is waiting for your decision. They have been sent nothing."],
    facts: p.facts,
    button: { label: "Review in COMPASS", url: p.url },
    after: [`Why: ${p.why}`, "Approve starts their follow-up like any other qualified lead. Not a fit stops all follow-up."],
  };
}

// ---------- proposals and client logins (Stage 58) ----------

export function proposalReady(p: { name: string; company: string; url: string }): EmailContent {
  const company = safeText(p.company);
  return {
    subject: "Your proposal from VERUS",
    body: [greeting(p.name), `Here is your proposal${company ? ` for ${company}` : ""}. It covers what we'd build, how long it takes and what you get.`, "The button opens your private page. You can accept or decline at the bottom of it."],
    button: { label: "Open your proposal", url: p.url },
    after: ["Questions first? Just reply to this email. It comes straight to me."],
  };
}

export function proposalReminder(step: 1 | 2, p: { name: string; company: string; url: string }): EmailContent {
  const company = safeText(p.company);
  const about = company ? ` for ${company}` : "";
  return step === 1
    ? {
        subject: "Your VERUS proposal is ready to read",
        body: [greeting(p.name), `Your proposal${about} is waiting for you. It covers what we'd build, how long it takes and what you get.`, "You can accept or decline at the bottom of the page."],
        button: { label: "Open your proposal", url: p.url },
        after: ["Questions first? Just reply to this email. It comes straight to me."],
      }
    : {
        subject: "Any questions about your proposal?",
        body: [greeting(p.name), `I wanted to check on the proposal${about}. If something in it isn't right for you, tell me and we'll change it.`, "If now isn't the time, you can decline on the same page and I won't send more reminders."],
        button: { label: "Open your proposal", url: p.url },
        after: ["Reply to this email with any question. It comes straight to me."],
      };
}

export function proposalAccepted(p: { name: string; company: string; proposalUrl: string; paymentUrl: string | null; payLabel: string }): EmailContent {
  const company = safeText(p.company);
  const signedCopy = { label: "Open your signed proposal", url: p.proposalUrl };
  return {
    subject: "Your VERUS proposal is signed",
    body: [
      greeting(p.name),
      `Thank you for accepting the proposal${company ? ` for ${company}` : ""}.`,
      p.paymentUrl ? "The next step is your payment, with the button below. Then we set your kickoff call." : "I'll be in touch to set your kickoff call and go over payment.",
    ],
    ...(p.paymentUrl ? { button: { label: p.payLabel, url: p.paymentUrl }, links: [signedCopy] } : { button: signedCopy }),
    after: [REPLY],
  };
}

export function staffProposalAccepted(p: { company: string; signedName: string | null; signedTitle: string | null; hasPaymentLink: boolean; clientEmail: string | null; url: string }): EmailContent {
  return {
    subject: `Proposal accepted: ${p.company}`,
    body: [
      `${p.company} accepted their proposal. They are now at the stage Client and marked as an Active Client, the build package is made, the payment schedule is set, and a "Schedule kickoff" task is on your list, due in 2 business days.`,
      p.hasPaymentLink ? "They were shown the payment button and it is in their confirmation email." : "No payment link was set on this proposal, so they have not been asked to pay. Send them one.",
      ...(p.clientEmail ? [] : ["There was no client email on the proposal, so they did not get a confirmation email."]),
    ],
    facts: [["Signed by", [p.signedName, p.signedTitle].filter(Boolean).join(", ") || "—"], ["Payment link", p.hasPaymentLink ? "Set" : "Not set"]],
    button: { label: "Open the proposal", url: p.url },
  };
}

type Owed = { label: string; amount: number; dueDate: string };

/** Stage 60 — a monthly payment, a few days before it is due and again that day. */
export function paymentReminder(p: Owed & { name: string; today: boolean; paymentUrl: string | null; proposalUrl: string | null }): EmailContent {
  const when = p.today ? "today" : `on ${formatLongDate(p.dueDate)}`;
  const signedCopy = p.proposalUrl ? [{ label: "Open your signed proposal", url: p.proposalUrl }] : undefined;
  return {
    subject: `Your payment of ${formatMoney(p.amount)} is due ${when}`,
    body: [greeting(p.name), `${p.label} for your VERUS build, ${formatMoney(p.amount)}, is due ${when}.`, ...(p.paymentUrl ? [] : ["VERUS will send you the payment details."])],
    ...(p.paymentUrl ? { button: { label: "Make your payment", url: p.paymentUrl } } : {}),
    links: signedCopy,
    after: ["If you've already paid, thank you, and you can ignore this one.", REPLY],
  };
}

export function staffPaymentOverdue(p: Owed & { company: string; days: number; clientEmail: string | null; url: string }): EmailContent {
  return {
    subject: `Payment ${p.days} days overdue: ${p.company}, ${formatMoney(p.amount)}`,
    body: [`${p.company} has not paid ${formatMoney(p.amount)}, due ${formatLongDate(p.dueDate)}. If it reached you another way, mark it paid on the proposal page.`],
    facts: [["Payment", p.label], ["Client email", p.clientEmail ?? "Not on the proposal, so no reminders were sent"]],
    button: { label: "Open the proposal", url: p.url },
  };
}

export function staffProposalDeclined(p: { company: string; reason: string | null; url: string }): EmailContent {
  return {
    subject: `Proposal declined: ${p.company}`,
    body: [`${p.company} declined their proposal. They are now in Nurture.`],
    facts: [["Reason", p.reason ?? "None given"]],
    button: { label: "Open the proposal", url: p.url },
  };
}

export function staffProposalUnsigned(p: { company: string; days: number; clientEmail: string | null; url: string }): EmailContent {
  return {
    subject: `Still unsigned after ${p.days} days: ${p.company}`,
    body: [`${p.company} has not accepted or declined the proposal you sent ${p.days} days ago. No more reminders go to them, so a call from you is the next step.`],
    facts: [["Client email", p.clientEmail ?? "Not on the proposal, so no reminders were sent"]],
    button: { label: "Open the proposal", url: p.url },
  };
}

export function clientInvite(p: { name: string; company: string; url: string }): EmailContent {
  const company = safeText(p.company);
  return {
    subject: "Your VERUS login",
    body: [greeting(p.name), `You now have a login to see your build${company ? ` for ${company}` : ""}: how far each part is, your next meeting, and your support tickets.`, "Set your password to get in. The button works once, for 24 hours."],
    button: { label: "Set your password", url: p.url },
    after: ["If the button has stopped working, reply to this email and I'll send a new one."],
  };
}

// ---------- layout ----------

/** Says only what the link does: confirmations and reminders for a call they book still arrive. */
const STOP_LABEL = "Stop follow-up email from VERUS";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

const SIGNER = "James Vance";

/** Builds the HTML and text versions, plus the copy kept in COMPASS (which carries no working links). stopUrl is set for visitors only; `signed` adds the sign-off and address without it. */
export function renderEmail(c: EmailContent, stopUrl: string | null, signed = Boolean(stopUrl)): { html: string; text: string; log: string } {
  const p = (s: string) => `<p style="margin:0 0 16px">${esc(s).replace(/\n/g, "<br>")}</p>`;
  const sign = signed ? `<p style="margin:24px 0 0">${esc(c.signature ?? SIGNER)}<br>VERUS Operating Partners</p>` : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(c.subject)}</title></head>
<body style="margin:0;background:#f4f4f0;padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#08090b;padding:18px 28px;${FONT};font-size:15px;font-weight:700;letter-spacing:2px;color:#ffffff"><img src="https://verusoperatingpartners.com/icon" width="28" height="28" alt="" style="vertical-align:middle;border:0;margin-right:10px"><span style="vertical-align:middle">VERUS</span></td></tr>
<tr><td style="padding:28px;${FONT};font-size:16px;line-height:1.55;color:#08090b">
${c.body.map((b) => (Array.isArray(b) ? `<ol style="margin:0 0 16px;padding-left:22px">${b.map((li) => `<li style="margin:0 0 8px">${esc(li)}</li>`).join("")}</ol>` : p(b))).join("\n")}
${c.facts?.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:1px solid #e3e3de">${c.facts.map(([k, v]) => `<tr><td valign="top" style="padding:9px 14px 9px 0;border-bottom:1px solid #e3e3de;${FONT};font-size:14px;color:#5a5c63;width:38%">${esc(k)}</td><td valign="top" style="padding:9px 0;border-bottom:1px solid #e3e3de;${FONT};font-size:15px;color:#08090b">${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("")}</table>` : ""}
${c.button ? `<p style="margin:8px 0 24px"><a href="${esc(c.button.url)}" style="display:inline-block;background:#c4f43b;color:#08090b;font-weight:700;text-decoration:none;padding:14px 26px;border-radius:999px">${esc(c.button.label)}</a></p>` : ""}
${(c.choices ?? []).map((b) => `<p style="margin:8px 0 12px"><a href="${esc(b.url)}" style="display:block;background:#c4f43b;color:#08090b;font-weight:700;text-align:center;text-decoration:none;padding:16px 26px;border-radius:999px">${esc(b.label)}</a></p>`).join("\n")}
${c.links?.length ? `<p style="margin:0 0 16px">${c.links.map((l) => `<a href="${esc(l.url)}" style="color:#08090b;font-weight:600">${esc(l.label)}</a>`).join(" &nbsp;&middot;&nbsp; ")}</p>` : ""}
${(c.after ?? []).map(p).join("\n")}${sign}
</td></tr>
${signed ? `<tr><td style="padding:18px 28px;border-top:1px solid #e3e3de;${FONT};font-size:13px;line-height:1.5;color:#5a5c63">VERUS Operating Partners, ${SITE_ADDRESS}${stopUrl ? `<br><a href="${esc(stopUrl)}" style="color:#5a5c63">${STOP_LABEL}</a>` : ""}</td></tr>` : ""}
</table></td></tr></table></body></html>`;

  const lines = (withLinks: boolean) =>
    [
      ...c.body.map((b) => (Array.isArray(b) ? b.map((li, i) => `${i + 1}. ${li}`).join("\n") : b)),
      ...(c.facts?.length ? [c.facts.map(([k, v]) => `${k}: ${v}`).join("\n")] : []),
      ...(c.button ? [withLinks ? `${c.button.label}: ${c.button.url}` : `[${c.button.label}]`] : []),
      ...(c.choices ?? []).map((b) => (withLinks ? `${b.label}: ${b.url}` : `[${b.label}]`)),
      ...(c.links?.length ? [c.links.map((l) => (withLinks ? `${l.label}: ${l.url}` : `[${l.label}]`)).join("\n")] : []),
      ...(c.after ?? []),
    ].join("\n\n");
  const text = signed
    ? `${lines(true)}\n\n${c.signature ?? SIGNER}\nVERUS Operating Partners\n\n--\nVERUS Operating Partners, ${SITE_ADDRESS}\n${stopUrl ? `${STOP_LABEL}: ${stopUrl}\n` : ""}`
    : `${lines(true)}\n`;
  return { html, text, log: lines(false) };
}
