"use client";

import { trackAdEvent } from "@/modules/tracking/adTags";
import { getVisitId } from "@/modules/tracking/visit";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { clearCarriedLead, parseCarriedLead, readCarriedLead } from "./carryLead";
import { Card } from "@/shared/ui/Card";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { PrivacyNote } from "@/shared/ui/PrivacyNote";
import { REVENUE_RANGES } from "./labels";
import { QuickScanResult } from "./QuickScanResult";
import { AnswerOptionButton } from "./AnswerOptionButton";
import { NotApplicableToggle } from "./NotApplicableToggle";
import type { Question, CategoryScoreDetail } from "./types";

type Step = "intake" | "questions" | "result";

type Intake = { fullName: string; email: string; phone: string; companyName: string; industry: string; revenueRange: string };

type ScanResultData = {
  enterpriseScore: number;
  bandLabel: string | null;
  bandDescription: string | null;
  categoryScores: CategoryScoreDetail[];
  notApplicableCount: number;
};

const noSubscribe = () => () => {};

export function QuickScanWizard({ questions }: { questions: Question[] }) {
  // Stage 52 — arriving from /start's hero form: their details are already on file, so skip straight to the questions.
  const carriedRaw = useSyncExternalStore(noSubscribe, readCarriedLead, () => null);
  const carried = useMemo(() => parseCarriedLead(carriedRaw), [carriedRaw]);
  const [chosenStep, setStep] = useState<Step>("intake");
  const step: Step = carried && chosenStep === "intake" ? "questions" : chosenStep;
  const [intake, setIntake] = useState<Intake>({ fullName: "", email: "", phone: "", companyName: "", industry: "", revenueRange: "" });
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [notApplicable, setNotApplicable] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ScanResultData | null>(null);

  const answeredCount = Object.keys(answers).length + notApplicable.size;
  const allAnswered = answeredCount === questions.length;

  // Each step (intake -> questions -> result) swaps the whole view, same
  // as a section change in the full runner — without this, submitting
  // from the bottom of the question list opened the result mid-scroll.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  function selectAnswer(questionId: string, value: number) {
    setAnswers((prev) => ({ ...prev, [questionId]: value }));
    setNotApplicable((prev) => {
      if (!prev.has(questionId)) return prev;
      const next = new Set(prev);
      next.delete(questionId);
      return next;
    });
  }

  function selectNotApplicable(questionId: string) {
    setNotApplicable((prev) => new Set(prev).add(questionId));
    setAnswers((prev) => {
      if (!(questionId in prev)) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
  }

  function handleIntakeSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!intake.fullName.trim() || !intake.companyName.trim() || !intake.email.trim()) return;
    setStep("questions");
  }

  async function handleFinalSubmit() {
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
          industry: intake.industry,
          revenue_range: intake.revenueRange,
          visitId: getVisitId(),
          page: window.location.pathname,
          answers: questions.map((q) =>
            notApplicable.has(q.id)
              ? { question_id: q.id, value: null, not_applicable: true }
              : { question_id: q.id, value: answers[q.id], not_applicable: false }
          ),
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error ?? "Something went wrong — try again.");
        setSubmitting(false);
        return;
      }
      setResult({
        enterpriseScore: payload.data.enterpriseScore,
        bandLabel: payload.data.bandLabel,
        bandDescription: payload.data.bandDescription,
        categoryScores: payload.data.categoryScores ?? [],
        notApplicableCount: payload.data.notApplicableCount ?? 0,
      });
      // A carried-over lead was already reported when the form was sent: report it once, not twice.
      if (!carried) trackAdEvent("lead");
      clearCarriedLead();
      setStep("result");
    } catch {
      setError("Something went wrong — check your connection and try again.");
      setSubmitting(false);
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
      />
    );
  }

  if (step === "intake") {
    return (
      <form onSubmit={handleIntakeSubmit} className="flex flex-col gap-5">
        <Card className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <FormField label="Your name" htmlFor="fullName">
              <Input id="fullName" required value={intake.fullName} onChange={(e) => setIntake({ ...intake, fullName: e.target.value })} />
            </FormField>
            <FormField label="Email" htmlFor="email">
              <Input id="email" type="email" required value={intake.email} onChange={(e) => setIntake({ ...intake, email: e.target.value })} />
            </FormField>
            <FormField label="Phone" htmlFor="phone">
              <Input id="phone" value={intake.phone} onChange={(e) => setIntake({ ...intake, phone: e.target.value })} />
            </FormField>
            <FormField label="Company name" htmlFor="companyName">
              <Input id="companyName" required value={intake.companyName} onChange={(e) => setIntake({ ...intake, companyName: e.target.value })} />
            </FormField>
            <FormField label="Industry" htmlFor="industry">
              <Input id="industry" value={intake.industry} onChange={(e) => setIntake({ ...intake, industry: e.target.value })} />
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
        </Card>
        <Button type="submit" variant="primary" className="w-full px-6 py-3.5 text-[13.5px] sm:w-auto">
          Start your free assessment
        </Button>
        <PrivacyNote />
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {carried ? (
        <Card className="flex flex-col gap-1">
          <p className="text-[13.5px] font-medium text-[var(--cream)]">
            Free assessment for {carried.fullName}, {carried.companyName}.
          </p>
          <p className="text-[12.5px] text-[var(--muted)]">Your details came over from the form. Just answer the questions.</p>
        </Card>
      ) : null}
      <Card className="flex flex-col gap-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--navy)]">
          <div className="h-full rounded-full bg-[var(--gold)] transition-[width] duration-150 ease-out" style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
        </div>
        <span className="text-[11px] text-[var(--muted)]">
          {answeredCount} of {questions.length} answered
        </span>
      </Card>

      {error ? <p className="text-[12.5px] text-[var(--red)]">{error}</p> : null}

      <div className="flex flex-col gap-4">
        {questions.map((q, i) => (
          <Card key={q.id} className="flex flex-col gap-2.5">
            <p className="text-[13.5px] font-medium text-[var(--cream)]">
              {i + 1}. {q.question_text}
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {q.answer_options
                .slice()
                .sort((a, b) => a.value - b.value)
                .map((opt) => (
                  <AnswerOptionButton
                    key={opt.value}
                    option={opt}
                    selected={answers[q.id] === opt.value}
                    onSelect={() => selectAnswer(q.id, opt.value)}
                  />
                ))}
            </div>
            <NotApplicableToggle selected={notApplicable.has(q.id)} onSelect={() => selectNotApplicable(q.id)} />
          </Card>
        ))}
      </div>

      <Button
        type="button"
        variant="primary"
        loading={submitting}
        disabled={!allAnswered}
        onClick={handleFinalSubmit}
        className="w-full px-6 py-3.5 text-[13.5px] sm:w-auto"
      >
        See my score
      </Button>
    </div>
  );
}
