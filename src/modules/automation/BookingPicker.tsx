"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { reportBooking } from "@/modules/tracking/adTags";
import { getVisitId } from "@/modules/tracking/visit";
import { formatCallTime } from "./time";

/** Who is booking. `details` asks for everything; a known lead is asked at most for a missing phone number; `call` moves an existing call. */
export type Booker = { kind: "new"; /** What they already told a form. */ details?: Partial<Record<Field, string>> } | { kind: "lead"; token: string; needsPhone: boolean; summary?: string } | { kind: "call"; token: string };

type Field = "fullName" | "companyName" | "email" | "phone";
const FIELDS: { name: Field; label: string; type: string; autoComplete: string }[] = [
  { name: "fullName", label: "Your name", type: "text", autoComplete: "name" },
  { name: "companyName", label: "Company", type: "text", autoComplete: "organization" },
  { name: "email", label: "Email", type: "email", autoComplete: "email" },
  { name: "phone", label: "Phone", type: "tel", autoComplete: "tel" },
];

function check(name: Field, value: string): string | undefined {
  const v = value.trim();
  if (name === "fullName") return v ? undefined : "Enter your name.";
  if (name === "companyName") return v ? undefined : "Enter your company's name.";
  if (name === "email") return /^\S+@\S+\.\S+$/.test(v) ? undefined : "Enter an email we can send the invite to.";
  return v.replace(/\D/g, "").length >= 7 ? undefined : "Enter a phone number we can call.";
}

const dayKey = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date(iso));
const part = (iso: string, tz: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: tz, ...options }).format(new Date(iso));

/** Pick a day, pick a time, confirm. Every time is shown in the visitor's own time zone. */
export function BookingPicker({ booker, heading = "Pick a time for your call." }: { booker: Booker; heading?: string }) {
  const [slots, setSlots] = useState<string[] | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [timeZone, setTimeZone] = useState("America/New_York");
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState<{ text: string; manage?: string } | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<{ startsAt: string; manage: string } | null>(null);
  const [reload, setReload] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const callToken = booker.kind === "call" ? booker.token : null;

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/public/booking/slots${callToken ? `?call=${encodeURIComponent(callToken)}` : ""}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("slots"))))
      .then((payload: { data: { slots: string[] } }) => {
        if (cancelled) return;
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
        setTimeZone(tz);
        setSlots(payload.data.slots);
        setLoadFailed(false);
        setDay((current) => {
          const days = payload.data.slots.map((s) => dayKey(s, tz));
          return current && days.includes(current) ? current : (days[0] ?? null);
        });
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [callToken, reload]);

  useEffect(() => {
    if (done) confirmation.current?.focus();
  }, [done]);

  const days = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const s of slots ?? []) map.set(dayKey(s, timeZone), [...(map.get(dayKey(s, timeZone)) ?? []), s]);
    return map;
  }, [slots, timeZone]);

  const fields = booker.kind === "new" ? FIELDS : booker.kind === "lead" && booker.needsPhone ? FIELDS.filter((f) => f.name === "phone") : [];

  async function confirm(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending || !slot) return;
    const data = new FormData(e.currentTarget);
    const value = (k: string) => String(data.get(k) ?? "").trim();
    const found: Partial<Record<Field, string>> = {};
    for (const f of fields) {
      const problem = check(f.name, value(f.name));
      if (problem) found[f.name] = problem;
    }
    setErrors(found);
    setFailure(null);
    const first = fields.find((f) => found[f.name]);
    if (first) {
      form.current?.querySelector<HTMLInputElement>(`[name=${first.name}]`)?.focus();
      return;
    }

    setSending(true);
    try {
      const moving = booker.kind === "call";
      const res = await fetch(moving ? "/api/public/call" : "/api/public/booking", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          moving
            ? { action: "reschedule", token: booker.token, startsAt: slot, timeZone }
            : {
                startsAt: slot,
                timeZone,
                token: booker.kind === "lead" ? booker.token : undefined,
                fullName: value("fullName"),
                companyName: value("companyName"),
                email: value("email"),
                phone: value("phone"),
                visitId: getVisitId(),
                page: window.location.pathname,
              }
        ),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok) {
        // Drop the private link from the address bar before any ad tag can read it.
        if (booker.kind === "lead" && window.location.pathname.startsWith("/book/")) window.history.replaceState(null, "", "/book");
        if (!moving) reportBooking();
        setDone(payload.data);
        return;
      }
      setFailure({ text: payload.error ?? "That didn't go through. Please try again in a moment.", manage: payload.manage });
      if (payload.taken) {
        setSlot(null);
        setReload((n) => n + 1);
      }
    } catch {
      setFailure({ text: "We couldn't reach the server. Check your connection and try again." });
    } finally {
      setSending(false);
    }
  }

  if (done) {
    return (
      <div ref={confirmation} tabIndex={-1} className="lead-form outline-none" role="status">
        <h2 className="text-[28px] leading-tight sm:text-[32px]">{booker.kind === "call" ? "Your call has moved." : "You're booked."}</h2>
        <p className="text-[19px] font-semibold leading-snug text-[var(--accent)]">{formatCallTime(done.startsAt, timeZone)}</p>
        <p className="text-[16px] leading-relaxed text-[var(--muted)]">
          A confirmation with a calendar invite is on its way to your inbox.
        </p>
        {/* A plain link: a full page load, so nothing on this page follows them to their private one. */}
        <a href={`/call/${done.manage}`} className="self-start text-[16px] font-semibold underline underline-offset-4">
          Reschedule or cancel
        </a>
      </div>
    );
  }

  return (
    <div className="lead-form">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-[24px] leading-tight sm:text-[28px]">{heading}</h2>
        <p className="text-[15px] leading-relaxed text-[var(--muted)]">
          {slots ? `30 minutes. Times are in your time zone (${timeZone.replace(/_/g, " ")}).` : "30 minutes, by phone or video."}
        </p>
      </div>

      {loadFailed && !slots ? (
        <div className="flex flex-col items-start gap-3">
          <p className="lead-error">We couldn&apos;t load the open times.</p>
          <button type="button" className="btn btn-secondary" onClick={() => setReload((n) => n + 1)}>
            Try again
          </button>
        </div>
      ) : !slots ? (
        <div className="slot-loading" role="status">
          Loading open times...
        </div>
      ) : slots.length === 0 ? (
        <p className="text-[16px] leading-relaxed">
          Every time in the next two weeks is taken. Please{" "}
          <a href="/contact" className="font-semibold underline underline-offset-4">
            send us a message
          </a>{" "}
          and we&apos;ll find one.
        </p>
      ) : (
        <>
          <div role="group" aria-label="Day" className="slot-days">
            {[...days.keys()].map((key) => {
              const sample = days.get(key)![0];
              return (
                <button
                  key={key}
                  type="button"
                  className="slot"
                  aria-pressed={key === day}
                  aria-label={part(sample, timeZone, { weekday: "long", month: "long", day: "numeric" })}
                  onClick={() => {
                    setDay(key);
                    setSlot(null);
                  }}
                >
                  <span className="text-[13px]">{part(sample, timeZone, { weekday: "short" })}</span>
                  <span className="text-[16px] font-bold">{part(sample, timeZone, { month: "short", day: "numeric" })}</span>
                </button>
              );
            })}
          </div>
          <div role="group" aria-label="Time" className="slot-times">
            {(days.get(day ?? "") ?? []).map((s) => (
              <button key={s} type="button" className="slot" aria-pressed={s === slot} onClick={() => setSlot(s)}>
                {part(s, timeZone, { hour: "numeric", minute: "2-digit" })}
              </button>
            ))}
          </div>

          {slot ? (
            <form ref={form} method="post" onSubmit={confirm} noValidate className="flex flex-col gap-4 border-t border-[var(--hairline-strong)] pt-5">
              <p className="text-[17px] font-semibold leading-snug" aria-live="polite">
                {formatCallTime(slot, timeZone)}
              </p>
              {booker.kind === "lead" && booker.summary ? <p className="text-[15px] leading-relaxed text-[var(--muted)]">{booker.summary}</p> : null}
              {fields.length ? (
                <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
                  {fields.map((f) => {
                    const error = errors[f.name];
                    return (
                      <div key={f.name} className="flex flex-col gap-1.5">
                        <label htmlFor={`book-${f.name}`}>{f.label}</label>
                        <input
                          id={`book-${f.name}`}
                          name={f.name}
                          type={f.type}
                          autoComplete={f.autoComplete}
                          required
                          defaultValue={booker.kind === "new" ? booker.details?.[f.name] : undefined}
                          aria-invalid={Boolean(error)}
                          aria-describedby={error ? `book-${f.name}-error` : undefined}
                          onChange={(e) => {
                            if (error && !check(f.name, e.target.value)) setErrors((all) => ({ ...all, [f.name]: undefined }));
                          }}
                        />
                        {error ? (
                          <p id={`book-${f.name}-error`} className="lead-error">
                            {error}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
              <button type="submit" className="btn btn-primary btn-lg w-full" aria-disabled={sending}>
                {sending ? "Saving..." : booker.kind === "call" ? "Move my call" : "Book this time"}
              </button>
            </form>
          ) : null}
        </>
      )}

      <div aria-live="assertive">
        {failure ? (
          <p className="lead-error">
            {failure.text}{" "}
            {failure.manage ? (
              <a href={`/call/${failure.manage}`} className="font-semibold underline underline-offset-4">
                See your call
              </a>
            ) : null}
          </p>
        ) : null}
      </div>
    </div>
  );
}
