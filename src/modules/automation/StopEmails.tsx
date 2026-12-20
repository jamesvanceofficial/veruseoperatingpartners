"use client";

import { useEffect, useState } from "react";

async function send(token: string): Promise<"done" | "invalid" | "failed"> {
  const res = await fetch("/api/public/stop", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null);
  return res?.ok ? "done" : res?.status === 404 ? "invalid" : "failed";
}

/** Opening the link is the one click: the page sends the request itself as soon as it loads in a browser. */
export function StopEmails({ token }: { token: string }) {
  const [state, setState] = useState<"working" | "done" | "invalid" | "failed">("working");

  useEffect(() => {
    let cancelled = false;
    send(token).then((result) => {
      if (!cancelled) setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const TEXT = {
    working: ["One moment...", "We're stopping the email now."],
    done: ["You're off the list.", "You won't get any more automated email from VERUS at this address. That includes call confirmations and reminders."],
    invalid: ["This link isn't valid.", "Open the stop link from the most recent email we sent you."],
    failed: ["That didn't go through.", "We couldn't save it. Please try again."],
  }[state];

  return (
    <div className="lead-form" role="status">
      <h2 className="text-[28px] leading-tight">{TEXT[0]}</h2>
      <p className="text-[16px] leading-relaxed text-[var(--muted)]">{TEXT[1]}</p>
      {state === "failed" ? (
        <button type="button" className="btn btn-primary self-start" onClick={() => send(token).then(setState)}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
