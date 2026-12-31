"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseCarriedLead, readCarriedLead } from "@/modules/assessments/carryLead";
import { readLead } from "@/modules/automation/rememberLead";
import { reportBooking, reportLead } from "@/modules/tracking/adTags";
import { getVisitId } from "@/modules/tracking/visit";
import { ChatDetailsForm } from "./ChatDetailsForm";
import { FORM_STARTED, hasStartedForm } from "./formStarted";
import type { ChatState } from "../web";

const URL = "/api/public/chat";
const KEY = "verus_chat";
const PAGES = /^\/(start|scan|book|contact)(\/|$)/;
const LOOK_EVERY_MS = 7000;

const saved = {
  get: () => {
    try {
      return window.localStorage.getItem(KEY);
    } catch {
      return null;
    }
  },
  set: (token: string) => {
    try {
      window.localStorage.setItem(KEY, token);
    } catch {
      // Storage blocked: the chat lasts as long as the page.
    }
  },
};

/** The private token this browser got from a form, or from the booking link it is on. */
function leadToken(pathname: string): string | null {
  const carried = parseCarriedLead(readCarriedLead())?.token;
  if (carried) return carried;
  try {
    const remembered = (JSON.parse(readLead() ?? "null") as { token?: string } | null)?.token;
    if (remembered) return remembered;
  } catch {
    // Not ours: no token.
  }
  return /^\/book\/([A-Za-z0-9_-]{20,64})$/.exec(pathname)?.[1] ?? null;
}

type Answer = { data?: ChatState; error?: string; newLead?: boolean };
const post = async (body: Record<string, unknown>): Promise<Answer> => {
  const res = await fetch(URL, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  const payload = (await res?.json().catch(() => null)) as Answer | null;
  return payload?.data || payload?.error ? payload : { error: "That didn't go through. Check your connection and try again." };
};

/** Stage 67 — the assistant's chat. Nothing shows until the server says it is on. */
export function ChatWidget() {
  const pathname = usePathname();
  const [on, setOn] = useState(false);
  const [started, setStarted] = useState(false);
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<ChatState | null>(null);
  const [draft, setDraft] = useState("");
  const [waiting, setWaiting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);

  const shows = PAGES.test(pathname) || (pathname === "/" && started);

  useEffect(() => {
    const check = () => setStarted(hasStartedForm() || true);
    const first = window.setTimeout(() => hasStartedForm() && setStarted(true));
    window.addEventListener(FORM_STARTED, check);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener(FORM_STARTED, check);
    };
  }, [pathname]);

  useEffect(() => {
    if (!shows) return;
    let gone = false;
    void fetch(URL)
      .then((r) => r.json())
      .then((r: { on?: boolean }) => !gone && setOn(Boolean(r.on)))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [shows]);

  const take = useCallback((a: Answer) => {
    if (!a.data) return setError(a.error ?? null);
    const next = a.data;
    saved.set(next.token);
    setError(null);
    setState((before) => {
      if (before && !before.booked && next.booked) reportBooking();
      return next;
    });
    if (next.form) setForm(true);
    if (next.hasDetails) setForm(false);
  }, []);

  const start = async () => {
    setOpen(true);
    if (state || busy.current) return;
    busy.current = true;
    take(await post({ action: "open", token: saved.get(), leadToken: leadToken(pathname), visitId: getVisitId(), page: pathname, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }));
    busy.current = false;
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || !state || busy.current) return;
    busy.current = true;
    setDraft("");
    setWaiting(text);
    setError(null);
    const answer = await post({ action: "send", token: state.token, text });
    if (!answer.data) setDraft(text);
    take(answer);
    setWaiting(null);
    busy.current = false;
    box.current?.focus();
  };

  // Look for an answer James typed himself.
  const token = state?.token;
  useEffect(() => {
    if (!open || !token) return;
    const timer = window.setInterval(async () => {
      if (document.hidden || busy.current) return;
      const a = await post({ action: "read", token });
      if (a.data && !busy.current) take({ data: { ...a.data, form: false } });
    }, LOOK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [open, token, take]);

  const count = state?.lines.length ?? 0;
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [count, waiting, form, open]);
  useEffect(() => {
    if (open) box.current?.focus();
  }, [open, token]);

  if (!on || !shows) return null;
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };
  return (
    <div className="chat">
      {open ? (
        <section role="dialog" aria-label={`Chat with ${state?.name ?? "the VERUS assistant"}`} className="chat-panel" onKeyDown={(e) => e.key === "Escape" && close()}>
          <header className="chat-head">
            <div>
              <p className="text-[15px] font-semibold text-[var(--white)]">{state?.name ?? "VERUS Assistant"}</p>
              <p className="text-[13px] text-[var(--muted)]">AI assistant at VERUS Operating Partners</p>
            </div>
            <button type="button" className="chat-close" onClick={close} aria-label="Close the chat">
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </header>
          <div ref={log} className="chat-log" role="log" aria-live="polite" tabIndex={0} aria-label="Messages">
            {state?.lines.map((l) => (
              <p key={l.id} className="chat-line" data-from={l.from}>
                {l.from === "owner" ? <span className="chat-who">James</span> : null}
                {l.text}
              </p>
            ))}
            {waiting ? (
              <>
                <p className="chat-line" data-from="lead">
                  {waiting}
                </p>
                {state?.waitingForOwner ? null : (
                  <p className="chat-typing" aria-label="Writing an answer">
                    <span />
                    <span />
                    <span />
                  </p>
                )}
              </>
            ) : null}
            {!state && !error ? <p className="text-[14px] text-[var(--muted)]">Opening the chat...</p> : null}
            {form && state && !state.hasDetails ? (
              <ChatDetailsForm
                onSend={async (details) => {
                  const a = await post({ action: "details", token: state.token, page: pathname, visitId: getVisitId(), timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...details });
                  if (!a.data) return a.error ?? "That didn't go through. Please try again.";
                  reportLead(a.newLead);
                  take(a);
                  return null;
                }}
              />
            ) : null}
          </div>
          {error ? (
            <p className="chat-error" role="alert">
              {error}
            </p>
          ) : null}
          {state?.closed ? (
            <p className="chat-foot text-[14px] text-[var(--muted)]">This chat has ended.</p>
          ) : (
            <form
              className="chat-foot"
              onSubmit={(e) => {
                e.preventDefault();
                void send();
              }}
            >
              {state && !state.hasDetails && !form && count > 2 ? (
                <button type="button" className="chat-details" onClick={() => setForm(true)}>
                  Add your details to book a call
                </button>
              ) : null}
              <div className="flex items-end gap-2">
                <label htmlFor="chat-message" className="sr-only">
                  Your message
                </label>
                <textarea
                  id="chat-message"
                  ref={box}
                  rows={1}
                  maxLength={1500}
                  value={draft}
                  placeholder="Write a message"
                  disabled={!state}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <button type="submit" className="btn btn-primary" disabled={!state || !draft.trim() || waiting !== null}>
                  Send
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}
      <button ref={button} type="button" className="btn btn-primary chat-button" hidden={open} onClick={() => void start()}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
        <span>Chat with us</span>
      </button>
    </div>
  );
}
