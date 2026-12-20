"use client";

import { useState } from "react";
import { BookingPicker } from "./BookingPicker";

/** The visitor's own page for a booked call: move it or cancel it. `start` comes from which link they pressed in the email. */
export function ManageCall({ token, start, rebookHref }: { token: string; start: "view" | "reschedule" | "cancel"; rebookHref: string }) {
  const [step, setStep] = useState<"view" | "reschedule" | "cancel" | "cancelled">(start);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    if (sending) return;
    setSending(true);
    setError(null);
    const res = await fetch("/api/public/call", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cancel", token }) }).catch(() => null);
    if (res?.ok) setStep("cancelled");
    else setError((await res?.json().catch(() => null))?.error ?? "We couldn't reach the server. Check your connection and try again.");
    setSending(false);
  }

  if (step === "reschedule") return <BookingPicker booker={{ kind: "call", token }} heading="Pick a new time." />;

  if (step === "cancelled") {
    return (
      <div className="lead-form" role="status">
        <h2 className="text-[28px] leading-tight">Your call is cancelled.</h2>
        <p className="text-[16px] leading-relaxed text-[var(--muted)]">The time is free again. If you want a different one, pick it whenever you&apos;re ready.</p>
        <a href={rebookHref} className="btn btn-primary btn-lg self-start">
          Pick a new time
        </a>
      </div>
    );
  }

  return (
    <div className="lead-form">
      <h2 className="text-[24px] leading-tight sm:text-[28px]">{step === "cancel" ? "Cancel this call?" : "Need to change it?"}</h2>
      <div className="flex flex-col gap-3 sm:flex-row">
        {step === "cancel" ? (
          <>
            <button type="button" className="btn btn-primary btn-lg" aria-disabled={sending} onClick={cancel}>
              {sending ? "Cancelling..." : "Yes, cancel it"}
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => setStep("reschedule")}>
              Pick a new time instead
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-primary btn-lg" onClick={() => setStep("reschedule")}>
              Reschedule
            </button>
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => setStep("cancel")}>
              Cancel the call
            </button>
          </>
        )}
      </div>
      <div aria-live="assertive">{error ? <p className="lead-error">{error}</p> : null}</div>
    </div>
  );
}
