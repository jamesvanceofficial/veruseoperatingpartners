"use client";

import { QualifyQuestions } from "@/modules/qualify/QualifyQuestions";
import { AgreementCheckbox } from "@/modules/qualify/AgreementCheckbox";
import { AGREEMENT_MISSED } from "@/modules/qualify/consent";
import { ANSWER_FIELDS, answerProblems, companyProblem, nameProblem, NO_ANSWERS, stillWrong, type AnswerProblems, type Answers } from "@/modules/qualify/rules";
import { rememberLead } from "@/modules/automation/rememberLead";
import { reportLead } from "@/modules/tracking/adTags";
import { sendStep } from "@/modules/tracking/funnel";
import { getVisitId } from "@/modules/tracking/visit";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Card } from "@/shared/ui/Card";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { cn } from "@/shared/ui/cn";
import { carryToAssessment, clearCarriedLead, parseCarriedLead, readCarriedLead, type CarriedLead } from "./carryLead";
import { loadProgress, saveProgress, type Progress } from "./progress";
import { STRENGTH_REPLY } from "./freeAssessment";
import { REVENUE_RANGES } from "./labels";
import { QuickScanResult } from "./QuickScanResult";
import type { Question, CategoryScoreDetail } from "./types";

type Step = "intake" | "questions" | "result";

type Intake = { fullName: string; email: string; phone: string; companyName: string; revenueRange: string };
type IntakeErrors = { fullName?: string; email?: string; companyName?: string };

type ScanResultData = {
  enterpriseScore: number;
  bandLabel: string | null;
  bandDescription: string | null;
  categoryScores: CategoryScoreDetail[];
  notApplicableCount: number;
  /** They qualify, but staff look at them first. */
  review: boolean;
  /** null: no call is offered. */
  bookHref: string | null;
};

/** How long a reply stays up before the next question appears on its own. */
const REPLY_MS = 2000;

const scoresOf = (p?: Progress): Record<string, number> => Object.fromEntries(Object.entries(p?.answers ?? {}).filter((a): a is [string, number] => a[1] !== null));
const skippedOf = (p?: Progress): Set<string> => new Set(Object.entries(p?.answers ?? {}).flatMap(([id, v]) => (v === null ? [id] : [])));
/** The first question without an answer; the last one when they are all there. */
const firstOpen = (questions: Question[], p: Progress): number => {
  const at = questions.findIndex((q) => !(q.id in p.answers));
  return at < 0 ? questions.length - 1 : at;
};

const noSubscribe = () => () => {};

/**
 * Stage 53 — one question per screen. A tap on 0 or 1 shows that question's
 * struggle reply, a tap on 2 or 3 the strength line; about two seconds later
 * (or at the next tap anywhere) the next question appears. Back steps to the
 * previous question to change it. After the last reply the answers go in.
 */
export function QuickScanWizard({ questions, resume }: { questions: Question[]; /** Stage 67: opened from a pick-up email, with the answers so far. */ resume?: { lead: CarriedLead; progress: Progress } }) {
  // Stage 52 — arriving from a hero form: their details are already on file, so skip straight to the questions.
  const carriedRaw = useSyncExternalStore(noSubscribe, readCarriedLead, () => null);
  // Stage 67 — the contact step here creates the lead too, so an unfinished assessment is never lost. Kept in memory for a browser that blocks storage.
  const [sentLead, setSentLead] = useState<CarriedLead | null>(null);
  const carried = useMemo(() => resume?.lead ?? sentLead ?? parseCarriedLead(carriedRaw), [resume, sentLead, carriedRaw]);
  const [chosenStep, setStep] = useState<Step>("intake");
  const step: Step = carried && chosenStep === "intake" ? "questions" : chosenStep;
  const [intake, setIntake] = useState<Intake>({ fullName: "", email: "", phone: "", companyName: "", revenueRange: "" });
  const [about, setAbout] = useState<Answers>(NO_ANSWERS);
  const [aboutErrors, setAboutErrors] = useState<AnswerProblems>({});
  const [intakeErrors, setIntakeErrors] = useState<IntakeErrors>({});
  const intakeForm = useRef<HTMLFormElement>(null);
  const [agreed, setAgreed] = useState(false);
  const [agreeError, setAgreeError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>(() => scoresOf(resume?.progress));
  const [notApplicable, setNotApplicable] = useState<Set<string>>(() => skippedOf(resume?.progress));
  const [index, setIndex] = useState(() => (resume ? firstOpen(questions, resume.progress) : 0));
  const [reply, setReply] = useState<{ text: string; strength: boolean } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultData | null>(null);
  const timer = useRef<number | null>(null);
  const questionHeading = useRef<HTMLHeadingElement>(null);

  // Each step (intake -> questions -> result) swaps the whole view.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // Stage 54 — the funnel steps only this page can see.
  useEffect(() => {
    if (step === "questions") sendStep("assessment_started");
    if (step === "result") sendStep("result_viewed");
  }, [step]);

  // Stage 67 — the answers are saved as they are given, so a reload, a restart of the site or another day picks up where they stopped.
  const token = carried?.token;
  const restored = useRef(Boolean(resume));
  useEffect(() => {
    if (!token || restored.current) return;
    restored.current = true;
    void loadProgress(token).then((p) => {
      if (!p || !Object.keys(p.answers).length) return;
      setAnswers((now) => (Object.keys(now).length ? now : scoresOf(p)));
      setNotApplicable((now) => (now.size ? now : skippedOf(p)));
      setIndex((now) => now || firstOpen(questions, p));
    });
  }, [token, questions]);

  const save = (nextAnswers: Record<string, number>, nextSkipped: Set<string>, position: number) => {
    if (token) saveProgress(token, { answers: { ...nextAnswers, ...Object.fromEntries([...nextSkipped].map((id) => [id, null])) }, position });
  };

  const current = questions[index];
  const isLast = index === questions.length - 1;

  const submit = useCallback(
    async (finalAnswers: Record<string, number>, finalNotApplicable: Set<string>) => {
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch("/api/public/scan", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            leadToken: carried?.token,
            full_name: carried?.fullName ?? intake.fullName,
            email: carried?.email ?? intake.email,
            phone: carried?.phone ?? intake.phone,
            company_name: carried?.companyName ?? intake.companyName,
            revenue_range: intake.revenueRange,
            ...(carried ? {} : about),
            visitId: getVisitId(),
            page: window.location.pathname,
            answers: questions.map((q) =>
              finalNotApplicable.has(q.id)
                ? { question_id: q.id, value: null, not_applicable: true }
                : { question_id: q.id, value: finalAnswers[q.id], not_applicable: false }
            ),
          }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(payload.error ?? "Something went wrong — try again.");
          setSubmitting(false);
          return;
        }
        const token = payload.data.bookingToken;
        setResult({
          enterpriseScore: payload.data.enterpriseScore,
          bandLabel: payload.data.bandLabel,
          bandDescription: payload.data.bandDescription,
          categoryScores: payload.data.categoryScores ?? [],
          notApplicableCount: payload.data.notApplicableCount ?? 0,
          review: payload.data.qualified === true && payload.data.canBook === false,
          bookHref: payload.data.canBook === false ? null : token ? `/book/${token}` : "/book",
        });
        // A carried-over lead was already reported when the form was sent: report it once, not twice.
        if (!carried) reportLead(payload.data.newLead);
        clearCarriedLead();
        setStep("result");
      } catch {
        setError("Something went wrong — check your connection and try again.");
        setSubmitting(false);
      }
    },
    [carried, intake, about, questions]
  );

  const advance = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setReply(null);
    if (isLast) {
      void submit(answers, notApplicable);
      return;
    }
    setIndex((i) => i + 1);
  }, [isLast, submit, answers, notApplicable]);

  // While a reply is up: it moves on by itself, or at the next tap or key press anywhere.
  useEffect(() => {
    if (!reply) return;
    timer.current = window.setTimeout(advance, REPLY_MS);
    const skip = () => advance();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        advance();
      }
    };
    document.addEventListener("click", skip);
    document.addEventListener("keydown", key);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
      document.removeEventListener("click", skip);
      document.removeEventListener("keydown", key);
    };
  }, [reply, advance]);

  // A new question: move focus to it, so keyboard and screen-reader users land on the question.
  useEffect(() => {
    if (step === "questions") questionHeading.current?.focus({ preventScroll: true });
  }, [index, step]);

  function choose(e: React.MouseEvent, q: Question, value: number) {
    e.stopPropagation();
    const nextAnswers = { ...answers, [q.id]: value };
    const nextSkipped = new Set([...notApplicable].filter((id) => id !== q.id));
    setAnswers(nextAnswers);
    setNotApplicable(nextSkipped);
    sendStep("question_answered", { question: index + 1, value });
    save(nextAnswers, nextSkipped, index + 1);
    setReply(value <= 1 ? { text: q.struggle_reply ?? "", strength: false } : { text: STRENGTH_REPLY, strength: true });
  }

  function skipQuestion(e: React.MouseEvent, q: Question) {
    e.stopPropagation();
    sendStep("question_answered", { question: index + 1, value: null });
    const nextNa = new Set(notApplicable).add(q.id);
    const nextAnswers = { ...answers };
    delete nextAnswers[q.id];
    setNotApplicable(nextNa);
    setAnswers(nextAnswers);
    setReply(null);
    save(nextAnswers, nextNa, index + 1);
    if (isLast) void submit(nextAnswers, nextNa);
    else setIndex((i) => i + 1);
  }

  function back(e: React.MouseEvent) {
    e.stopPropagation();
    if (timer.current) window.clearTimeout(timer.current);
    setReply(null);
    setIndex((i) => Math.max(0, i - 1));
  }

  async function handleIntakeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (starting) return;
    const found: IntakeErrors = {
      fullName: nameProblem(intake.fullName) ?? undefined,
      email: /^\S+@\S+\.\S+$/.test(intake.email.trim()) ? undefined : "Enter an email we can reply to.",
      companyName: companyProblem(intake.companyName) ?? undefined,
    };
    const unanswered = answerProblems(about);
    setIntakeErrors(found);
    setAboutErrors(unanswered);
    setAgreeError(agreed ? null : AGREEMENT_MISSED);
    setStartError(null);
    const first = (["fullName", "email", "companyName"] as const).find((k) => found[k]) ?? ANSWER_FIELDS.find((k) => unanswered[k]) ?? (agreed ? undefined : "agreed");
    if (first) {
      intakeForm.current?.querySelector<HTMLElement>(`[name=${first}]`)?.focus();
      return;
    }
    setStarting(true);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...intake, ...about, agreed, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, visitId: getVisitId(), page: window.location.pathname }),
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && typeof payload?.data?.assessmentToken === "string") {
        const details = { fullName: intake.fullName.trim(), companyName: intake.companyName.trim(), email: intake.email.trim(), phone: intake.phone.trim() };
        rememberLead(payload);
        reportLead(payload.data.newLead);
        carryToAssessment(payload, details);
        restored.current = true;
        setSentLead({ token: payload.data.assessmentToken, ...details });
        setStep("questions");
        return;
      }
      setStartError(res.status === 400 && payload.error ? payload.error : "That didn't go through. Please try again in a moment.");
    } catch {
      setStartError("We couldn't reach the server. Check your connection and try again.");
    } finally {
      setStarting(false);
    }
  }

  if (step === "result" && result) {
    return (
      <QuickScanResult
        score={result.enterpriseScore}
        bandLabel={result.bandLabel}
        bandDescription={result.bandDescription}
        categoryScores={result.categoryScores}
        notApplicableCount={result.notApplicableCount}
        bookHref={result.bookHref ?? undefined}
        thanks={result.bookHref !== null ? undefined : result.review ? "review" : "not-qualified"}
        onBook={() => sendStep("booking_clicked")}
      />
    );
  }

  if (step === "intake") {
    const wrong = (k: keyof IntakeErrors) => ({ "aria-invalid": Boolean(intakeErrors[k]), "aria-describedby": intakeErrors[k] ? `${k}-error` : undefined });
    const message = (k: keyof IntakeErrors) => (intakeErrors[k] ? <p id={`${k}-error`} className="lead-error">{intakeErrors[k]}</p> : null);
    const change = (next: Partial<Intake>) => {
      setIntake({ ...intake, ...next });
      setIntakeErrors((old) => ({ ...old, ...Object.fromEntries(Object.keys(next).map((k) => [k, undefined])) }));
    };
    return (
      <form ref={intakeForm} noValidate onSubmit={handleIntakeSubmit} className="flex flex-col gap-5">
        <Card className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField label="Your name" htmlFor="fullName">
              <Input id="fullName" name="fullName" autoComplete="name" required {...wrong("fullName")} value={intake.fullName} onChange={(e) => change({ fullName: e.target.value })} />
              {message("fullName")}
            </FormField>
            <FormField label="Email" htmlFor="email">
              <Input id="email" name="email" type="email" autoComplete="email" required {...wrong("email")} value={intake.email} onChange={(e) => change({ email: e.target.value })} />
              {message("email")}
            </FormField>
            <FormField label="Phone" htmlFor="phone">
              <Input id="phone" value={intake.phone} onChange={(e) => setIntake({ ...intake, phone: e.target.value })} />
            </FormField>
            <FormField label="Company name" htmlFor="companyName">
              <Input id="companyName" name="companyName" autoComplete="organization" required {...wrong("companyName")} value={intake.companyName} onChange={(e) => change({ companyName: e.target.value })} />
              {message("companyName")}
            </FormField>
            <FormField label="Annual revenue" htmlFor="revenueRange">
              <Select id="revenueRange" value={intake.revenueRange} onChange={(e) => setIntake({ ...intake, revenueRange: e.target.value })}>
                <option value="">Prefer not to say</option>
                {REVENUE_RANGES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <QualifyQuestions
            value={about}
            errors={aboutErrors}
            onChange={(next) => {
              setAbout(next);
              setAboutErrors((old) => stillWrong(old, next));
            }}
          />
        </Card>
        <AgreementCheckbox
          checked={agreed}
          error={agreeError}
          onChange={(v) => {
            setAgreed(v);
            if (v) setAgreeError(null);
          }}
        />
        <div aria-live="assertive">{startError ? <p className="lead-error">{startError}</p> : null}</div>
        <Button type="submit" variant="primary" loading={starting} className="w-full px-6 py-3.5 text-[13.5px] sm:w-auto">
          Start your free assessment
        </Button>
      </form>
    );
  }

  if (submitting || !current) {
    return (
      <Card strong className="flex flex-col items-center gap-3 px-6 py-12 text-center">
        <p role="status" className="text-[19px] font-semibold text-[var(--text)]">{error ? "That didn't go through." : "Working out your score..."}</p>
        {error ? (
          <>
            <p className="text-[13px] text-[var(--red)]">{error}</p>
            <Button type="button" variant="primary" onClick={() => void submit(answers, notApplicable)}>
              Try again
            </Button>
          </>
        ) : null}
      </Card>
    );
  }

  const options = current.answer_options.slice().sort((a, b) => a.value - b.value);
  const chosen = answers[current.id];

  return (
    <div className="flex flex-col gap-4">
      {resume ? (
        <p className="text-center text-[14px] text-[var(--muted)]">Welcome back, {carried?.fullName}. Your answers are saved.</p>
      ) : carried && !sentLead && index === 0 ? (
        <p className="text-center text-[13px] text-[var(--muted)]">
          Free assessment for {carried.fullName}, {carried.companyName}. Your details came over from the form.
        </p>
      ) : null}

      <Card strong className="flex flex-col gap-5 p-5 sm:p-7">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-3">
            <span className="text-[13px] font-semibold text-[var(--text)]">
              Question {index + 1} of {questions.length}
            </span>
            {index > 0 ? (
              <button type="button" onClick={back} className="min-h-11 px-2 text-[14px] font-medium text-[var(--muted)] underline-offset-4 hover:text-[var(--text)] hover:underline">
                &larr; Back
              </button>
            ) : null}
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--ground)]" role="progressbar" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={index + (reply ? 1 : 0)} aria-label="Progress">
            <div className="h-full rounded-full bg-[var(--mark)] transition-[width] duration-200 ease-out motion-reduce:transition-none" style={{ width: `${((index + (reply ? 1 : 0)) / questions.length) * 100}%` }} />
          </div>
        </div>

        <h2 ref={questionHeading} tabIndex={-1} key={current.id} className="text-[21px] font-semibold leading-snug text-[var(--text)] outline-none motion-safe:animate-[fade-in_200ms_ease-out] sm:text-[24px]">
          {current.question_text}
        </h2>

        <div className="flex flex-col gap-2.5">
          {options.map((opt) => (
            <button
              key={opt.value}
              type="button"
              disabled={Boolean(reply)}
              aria-pressed={chosen === opt.value}
              onClick={(e) => choose(e, current, opt.value)}
              className={cn(
                "min-h-[56px] w-full rounded-[14px] border px-4 py-3 text-left text-[16px] leading-snug transition-colors motion-reduce:transition-none",
                chosen === opt.value
                  ? "border-[var(--mark)] bg-[color-mix(in_srgb,var(--mark)_14%,transparent)] text-[var(--text)]"
                  : "border-[var(--hairline-strong)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--mark)]",
                reply && chosen !== opt.value && "opacity-50"
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div aria-live="polite" className="min-h-[3.5rem]">
          {reply ? (
            <p
              className={cn(
                "rounded-[14px] border-l-4 px-4 py-3 text-[15px] leading-snug motion-safe:animate-[fade-in_200ms_ease-out]",
                reply.strength ? "border-[var(--green)] text-[var(--text)]" : "border-[var(--mark)] text-[var(--text)]"
              )}
            >
              {reply.text}
            </p>
          ) : (
            <button type="button" onClick={(e) => skipQuestion(e, current)} className="min-h-11 text-[13px] text-[var(--muted)] underline-offset-4 hover:text-[var(--text)] hover:underline">
              Doesn&apos;t apply to my business
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}
