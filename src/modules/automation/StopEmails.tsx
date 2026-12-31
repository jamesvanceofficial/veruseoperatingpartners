"use client";

import { useEffect, useState } from "react";

async function send(url: string, token: string): Promise<"done" | "invalid" | "failed"> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) }).catch(() => null);
  return res?.ok ? "done" : res?.status === 404 ? "invalid" : "failed";
}

/** Opening the link is the one click: the page sends the request itself as soon as it loads in a browser. */
export function StopEmails({ token, url = "/api/public/stop", done }: { token: string; url?: string; /** What to say once it is done, instead of the follow-up wording. */ done?: string }) {
  const [state, setState] = useState<"working" | "done" | "invalid" | "failed">("working");

  useEffect(() => {
    let cancelled = false;
    send(url, token).then((result) => {
      if (!cancelled) setState(result);
    });
    return () => {
      cancelled = true;
    };
  }, [token, url]);

  const TEXT = {
    working: ["One moment...", done ? "We're taking your address off the list now." : "We're stopping the follow-up email now."],
    done: ["You're off the list.", done ?? "We won't send this address any more follow-up or missed-call email. If you book a call, you'll still get its confirmation, calendar invite and reminders, and any change to its time."],
    invalid: ["This link isn't valid.", "Open the stop link from the most recent email we sent you."],
    failed: ["That didn't go through.", "We couldn't save it. Please try again."],
  }[state];

  return (
    <div className="lead-form" role="status">
      <h2 className="text-[28px] leading-tight">{TEXT[0]}</h2>
      <p className="text-[16px] leading-relaxed text-[var(--muted)]">{TEXT[1]}</p>
      {state === "failed" ? (
        <button type="button" className="btn btn-primary self-start" onClick={() => send(url, token).then(setState)}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
