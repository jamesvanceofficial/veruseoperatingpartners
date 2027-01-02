"use client";

import { useCallback, useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { carryToAssessment } from "@/modules/assessments/carryLead";
import { markFormStarted } from "@/modules/assistant/ui/formStarted";
import { rememberLead } from "@/modules/automation/rememberLead";
import { adPain, blank, cameFromAd, loadForm, loadSent, saveForm, saveSent, type Saved, type Sent } from "@/modules/leadForm/saved";
import {
  answersIn, canSaveStart, companyIn, HURT_LABELS, HURT_REPLIES, hurtOrder, hurtWords, NEW_FORM, problemsOn, QUESTIONS, ROLE_REPLIES, SENT, STEP_COUNT, stepAfter, stepBefore, TEAM_REPLIES, TYPE_REPLIES,
  type FormState, type Hurt, type Problems, type StepNumber,
} from "@/modules/leadForm/steps";
import { AgreementCheckbox } from "@/modules/qualify/AgreementCheckbox";
import { AGREEMENT_MISSED } from "@/modules/qualify/consent";
import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, ROLES, ROLE_LABELS, TEAM_SIZES, TEAM_SIZE_LABELS } from "@/modules/qualify/rules";
import { reportLead } from "@/modules/tracking/adTags";
import { sendFormStep } from "@/modules/tracking/funnel";
import { getVisitId } from "@/modules/tracking/visit";
import { NextStep } from "./NextStep";

/** Anchor the form carries; links and the phone call bar scroll to it. One form per page. */
export const LEAD_FORM_ID = "lead-form";

/** How long the line under an answer stays before the next question appears on its own. */
const REPLY_MS = 2000;
/** How long the first question may wait to learn which ad they came from. */
const AD_WAIT_MS = 700;
const SAVE_MS = 1000;

const noSubscribe = () => () => {};

/**
 * Stage 74 — the one lead form, one question per screen: the heroes, /contact and the case studies. The server draws
 * the first question; once the page is running it starts over from whatever this browser kept.
 */
export function LeadForm() {
  const running = useSyncExternalStore(noSubscribe, () => true, () => false);
  // The anchor stays the same element whatever is inside it: the phone call bar watches it.
  return (
    <div id={LEAD_FORM_ID} className="step-anchor">
      <Steps key={String(running)} running={running} />
    </div>
  );
}

function Steps({ running }: { running: boolean }) {
  const [saved, setSaved] = useState<Saved>(() => (running ? (loadForm() ?? blank(NEW_FORM)) : { form: NEW_FORM, token: "" }));
  const [sent, setSent] = useState<Sent | null>(() => (running ? loadSent() : null));
  const [order, setOrder] = useState<Hurt[]>(() => hurtOrder(null));
  const [waiting, setWaiting] = useState(() => running && cameFromAd());
  const [reply, setReply] = useState<string | null>(null);
  const [problems, setProblems] = useState<Problems>({});
  const [agreed, setAgreed] = useState(false);
  const [agreeError, setAgreeError] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const box = useRef<HTMLFormElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  /** The visitor changed the step: only then may the page move to it. */
  const moved = useRef(false);
  const furthest = useRef(0);
  const savedAs = useRef("");
  const finished = useRef(false);
  const { form } = saved;
  const { step } = form;

  const change = (next: Partial<FormState>) => {
    const all = { ...saved, form: { ...form, ...next } };
    setSaved(all);
    saveForm(all);
    setProblems((old) => Object.fromEntries(Object.entries(old).filter(([k]) => !(k in next))));
  };
  const go = (to: StepNumber) => {
    moved.current = true;
    setReply(null);
    setProblems({});
    setFailure(null);
    change({ step: to });
  };

  // ---------- the answer their ad is about comes first ----------
  useEffect(() => {
    if (!running) return;
    const stop = new AbortController();
    const timer = window.setTimeout(() => stop.abort(), AD_WAIT_MS);
    void adPain(stop.signal)
      .then((first) => setOrder(hurtOrder(first)))
      .catch(() => {})
      .finally(() => {
        window.clearTimeout(timer);
        setWaiting(false);
      });
    return () => window.clearTimeout(timer);
  }, [running]);

  // ---------- how far they get ----------
  const reached = useCallback((n: number) => {
    if (n <= furthest.current) return;
    furthest.current = n;
    sendFormStep(n);
  }, []);
  const seen = useEffectEvent(() => reached(step));
  useEffect(() => {
    const el = box.current;
    if (!running || !el) return;
    // A form further down the page counts once it is really on screen.
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      seen();
    }, { threshold: 0.3 });
    watch.observe(el);
    return () => watch.disconnect();
  }, [running]);

  useEffect(() => {
    if (!moved.current) return;
    reached(step);
    const el = box.current;
    const target = step === 5 || step === 6 ? el?.querySelector<HTMLElement>("input") : heading.current;
    target?.focus({ preventScroll: true });
    const at = el?.getBoundingClientRect();
    if (at && (at.top < 0 || at.bottom > window.innerHeight)) el?.scrollIntoView({ block: "start" });
  }, [step, reached]);

  // ---------- the line that answers them, then the next question ----------
  const onward = useEffectEvent(() => go(stepAfter(form)));
  useEffect(() => {
    if (!reply) return;
    const timer = window.setTimeout(() => onward(), REPLY_MS);
    const tap = (e: MouseEvent) => {
      if (!(e.target as Element | null)?.closest?.("[data-back]")) onward();
    };
    const key = (e: KeyboardEvent) => {
      if (e.repeat || !["Enter", " ", "ArrowRight"].includes(e.key) || (e.target as Element | null)?.closest?.("[data-back]")) return;
      e.preventDefault();
      onward();
    };
    // From the next moment on, so the tap that gave the answer isn't also the tap that skips the line.
    const listen = window.setTimeout(() => {
      document.addEventListener("click", tap);
      document.addEventListener("keydown", key);
    });
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(listen);
      document.removeEventListener("click", tap);
      document.removeEventListener("keydown", key);
    };
  }, [reply]);

  // ---------- they typed a phone or an email: kept in COMPASS even if they leave now ----------
  const body = () => ({
    startToken: saved.token, fullName: form.fullName.trim(), companyName: companyIn(form), email: form.email.trim(), phone: form.phone.trim(), biggestProblem: hurtWords(form), ...answersIn(form),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, visitId: getVisitId(), page: window.location.pathname,
  });
  const keep = useEffectEvent(() => {
    if (finished.current || !canSaveStart(form)) return;
    const now = JSON.stringify(body());
    if (now === savedAs.current) return;
    savedAs.current = now;
    fetch("/api/public/form-start", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: now }).catch(() => {});
  });
  useEffect(() => {
    if (step !== 7) return;
    const timer = window.setTimeout(() => keep(), SAVE_MS);
    return () => window.clearTimeout(timer);
  }, [step, form.email, form.phone]);
  useEffect(() => {
    const leaving = () => {
      if (document.visibilityState === "hidden") keep();
    };
    const gone = () => keep();
    document.addEventListener("visibilitychange", leaving);
    window.addEventListener("pagehide", gone);
    return () => {
      document.removeEventListener("visibilitychange", leaving);
      window.removeEventListener("pagehide", gone);
    };
  }, []);

  function choose(next: Partial<FormState>, answer: string) {
    if (reply) return;
    change(next);
    setReply(answer);
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending || reply) return;
    const found = problemsOn(step, form);
    setProblems(found);
    setFailure(null);
    if (step === 7) setAgreeError(agreed ? null : AGREEMENT_MISSED);
    const first = Object.keys(found)[0] ?? (step === 7 && !agreed ? "agreed" : undefined);
    if (first) {
      box.current?.querySelector<HTMLElement>(`[name=${first}]`)?.focus();
      return;
    }
    if (step === 1) return setReply(HURT_REPLIES[form.hurt!]);
    if (step === 4) return setReply(TYPE_REPLIES[form.businessType!]);
    if (step !== 7) return go(stepAfter(form));

    setSending(true);
    finished.current = true;
    try {
      const details = body();
      const res = await fetch("/api/public/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...details, agreed }) });
      const payload = await res.json().catch(() => null);
      if (res.ok) {
        rememberLead(payload);
        reportLead(payload?.data?.newLead);
        carryToAssessment(payload, { fullName: details.fullName, companyName: details.companyName, email: details.email, phone: details.phone });
        reached(SENT);
        const now: Sent = { first: details.fullName.split(/\s+/)[0], canBook: payload?.data?.canBook !== false, bookHref: "/book" };
        saveSent(now);
        moved.current = true;
        setSent(now);
        return;
      }
      setFailure(res.status === 400 && payload?.error ? payload.error : "That didn't go through. Please try again in a moment.");
    } catch {
      setFailure("We couldn't reach the server. Check your connection and try again.");
    }
    finished.current = false;
    setSending(false);
  }

  if (sent) return <NextStep sent={sent} focus={moved} />;

  const wrong = (key: keyof Problems) => ({ "aria-invalid": Boolean(problems[key]), "aria-describedby": problems[key] ? `lead-${key}-error` : undefined });
  const error = (key: keyof Problems) => (problems[key] ? <p id={`lead-${key}-error`} className="lead-error">{problems[key]}</p> : null);
  const choices = <T extends string>(list: readonly T[], labels: Record<T, string>, chosen: T | null, pick: (v: T) => void, two = false) => (
    <div role="group" aria-labelledby="lead-question" className="step-choices" data-two={two || undefined} data-waiting={(waiting && step === 1) || undefined}>
      {list.map((o) => (
        <button key={o} type="button" className="step-choice" aria-pressed={chosen === o} aria-disabled={Boolean(reply)} onClick={() => (reply ? undefined : pick(o))}>
          {labels[o]}
        </button>
      ))}
    </div>
  );
  const text = (key: "companyName" | "fullName" | "email" | "phone" | "hurtOther" | "businessTypeOther" | "website", o: { label?: React.ReactNode; type?: string; autoComplete: string; inputMode?: "email" | "tel" | "url"; max?: number; problem?: keyof Problems }) => (
    <div className="flex flex-col gap-1.5">
      {o.label ? <label htmlFor={`lead-${key}`}>{o.label}</label> : null}
      <input
        id={`lead-${key}`}
        name={o.problem ?? key}
        type={o.type ?? "text"}
        inputMode={o.inputMode}
        autoComplete={o.autoComplete}
        autoCapitalize={o.type === "email" || o.inputMode === "url" ? "none" : undefined}
        maxLength={o.max ?? 200}
        aria-labelledby={o.label ? undefined : "lead-question"}
        aria-required={key === "website" ? undefined : true}
        readOnly={Boolean(reply)}
        {...wrong(o.problem ?? (key as keyof Problems))}
        value={form[key] ?? ""}
        onChange={(e) => change({ [key]: e.target.value })}
      />
      {error(o.problem ?? (key as keyof Problems))}
    </div>
  );
  const other = (step === 1 && form.hurt === "other") || (step === 4 && form.businessType === "other");
  // A choice moves on by itself. The button is for typed answers, and for someone who came back to an answer and keeps it.
  const answered = step <= 4 && !Object.keys(problemsOn(step, form)).length;

  return (
    // method="post" only matters before the page is running: a native submit must never put someone's details in the address.
    <form onFocus={markFormStarted} ref={box} method="post" onSubmit={submit} noValidate aria-label="Get your free assessment" className="lead-form step-form">
      <div className="step-top">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <p className="text-[15px] font-semibold text-[var(--white)]">
            Step {step} of {STEP_COUNT}
          </p>
          {step > 1 ? (
            <button type="button" data-back className="step-back" onClick={() => go(stepBefore(form))}>
              <span aria-hidden="true">&larr; </span>Back
            </button>
          ) : null}
        </div>
        <div className="step-bar" role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={STEP_COUNT} aria-valuenow={step} aria-valuetext={`Step ${step} of ${STEP_COUNT}`}>
          <div style={{ width: `${(step / STEP_COUNT) * 100}%` }} />
        </div>
      </div>

      <div key={step} className="step-body">
        <h2 id="lead-question" ref={heading} tabIndex={-1} className="step-question">
          {QUESTIONS[step]}
        </h2>
        {step === 1 ? choices(order, HURT_LABELS, form.hurt, (hurt) => (hurt === "other" ? change({ hurt }) : choose({ hurt }, HURT_REPLIES[hurt]))) : null}
        {step === 1 && form.hurt === "other" ? text("hurtOther", { label: "In a few words", autoComplete: "off", problem: "hurt" }) : null}
        {step === 2 ? choices(ROLES, ROLE_LABELS, form.role, (role) => choose({ role }, ROLE_REPLIES[role])) : null}
        {step === 3 ? choices(TEAM_SIZES, TEAM_SIZE_LABELS, form.teamSize, (teamSize) => choose({ teamSize }, TEAM_REPLIES[teamSize])) : null}
        {step === 4 ? choices(BUSINESS_TYPES, BUSINESS_TYPE_LABELS, form.businessType, (businessType) => (businessType === "other" ? change({ businessType }) : choose({ businessType }, TYPE_REPLIES[businessType])), true) : null}
        {step === 4 && form.businessType === "other" ? text("businessTypeOther", { label: "What kind of business?", autoComplete: "off", max: 80, problem: "businessType" }) : null}
        {step === 5 ? text("companyName", { autoComplete: "organization" }) : null}
        {step === 5
          ? text("website", {
              label: (
                <>
                  Website or business Facebook page <span className="font-normal text-[var(--muted-dark)]">(optional)</span>
                </>
              ),
              autoComplete: "url",
              inputMode: "url",
              max: 300,
            })
          : null}
        {step === 6 ? text("fullName", { autoComplete: "name" }) : null}
        {step === 7 ? (
          <>
            {text("phone", { label: "Phone", type: "tel", inputMode: "tel", autoComplete: "tel", max: 40 })}
            {text("email", { label: "Email", type: "email", inputMode: "email", autoComplete: "email" })}
            <AgreementCheckbox
              checked={agreed}
              error={agreeError}
              onChange={(v) => {
                setAgreed(v);
                if (v) setAgreeError(null);
              }}
            />
          </>
        ) : null}
        <div aria-live="polite" className="step-reply-slot" data-empty={(!reply && step > 4) || undefined}>
          {reply ? <p className="step-reply">{reply}</p> : null}
        </div>
        <div aria-live="assertive">{failure ? <p className="lead-error">{failure}</p> : null}</div>
        {step === 7 ? (
          <button type="submit" className="btn btn-primary btn-lg w-full" aria-disabled={sending}>
            {sending ? "Sending..." : "See my next step"}
          </button>
        ) : !reply && (step > 4 || other || answered) ? (
          <button type="submit" className="btn btn-primary btn-lg w-full">
            Next
          </button>
        ) : null}
      </div>
    </form>
  );
}
