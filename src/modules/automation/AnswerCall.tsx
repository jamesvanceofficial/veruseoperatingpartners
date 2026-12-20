"use client";

import { useEffect, useState } from "react";
import type { MissedEmail, Outcome } from "./outcome";

type Answer = { outcome: Outcome; email: MissedEmail; visitor: string; already: boolean };

const EMAIL: Record<MissedEmail, string> = {
  now: "The missed-call email is on its way to them now.",
  later: "It's outside sending hours, so the missed-call email goes out at the next opening time.",
  already: "They already had the missed-call email for this call, so it won't go out again.",
  off: "Missed-call emails are switched off in Settings, so they won't get one.",
  stopped: "They asked for no more follow-up email, so they won't get one.",
  rebooked: "They already have another call booked, so they won't get the missed-call email.",
  moved_on: "Their deal has already moved to a later stage, so they won't get the missed-call email.",
  none: "",
};

/** Opening the link is the one tap: the page records the answer itself as soon as it loads in a browser. */
export function AnswerCall({ token, outcome }: { token: string; outcome: Outcome }) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/public/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, outcome }) })
      .then(async (res) => ({ ok: res.ok, body: await res.json().catch(() => ({})) }))
      .catch(() => ({ ok: false, body: { error: "We couldn't reach the server. Check your connection." } }))
      .then(({ ok, body }) => {
        if (cancelled) return;
        if (ok) setAnswer(body.data);
        else setError(body.error ?? "That didn't go through.");
      });
    return () => {
      cancelled = true;
    };
  }, [token, outcome, attempt]);

  if (error) {
    return (
      <div className="lead-form" role="status">
        <h2 className="text-[28px] leading-tight">That wasn&apos;t saved.</h2>
        <p className="text-[16px] leading-relaxed text-[var(--muted)]">{error}</p>
        <button
          type="button"
          className="btn btn-primary self-start"
          onClick={() => {
            setError(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!answer) {
    return (
      <div className="lead-form" role="status">
        <h2 className="text-[28px] leading-tight">One moment...</h2>
      </div>
    );
  }
  const held = answer.outcome === "held";
  return (
    <div className="lead-form" role="status">
      <h2 className="text-[28px] leading-tight">{answer.already ? "Already answered." : held ? "Marked as held." : "Marked as a no-show."}</h2>
      <p className="text-[16px] leading-relaxed text-[var(--muted)]">
        {answer.already
          ? `The call with ${answer.visitor} is marked as ${held ? "held" : "a no-show"}. You can change it on the meeting page in COMPASS.`
          : held
            ? `The call with ${answer.visitor} happened. They won't get a missed-call email.`
            : `${answer.visitor} missed the call. ${EMAIL[answer.email]}`}
      </p>
    </div>
  );
}
