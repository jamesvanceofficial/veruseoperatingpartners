"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { rememberLead } from "@/modules/automation/rememberLead";
import { QualifyQuestions } from "@/modules/qualify/QualifyQuestions";
import { AgreementCheckbox } from "@/modules/qualify/AgreementCheckbox";
import { AGREEMENT_MISSED } from "@/modules/qualify/consent";
import { ANSWER_FIELDS, answerProblems, companyProblem, nameProblem, NO_ANSWERS, stillWrong, type AnswerProblems, type Answers } from "@/modules/qualify/rules";
import { reportLead } from "@/modules/tracking/adTags";
import { getVisitId } from "@/modules/tracking/visit";
import { Card } from "@/shared/ui/Card";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { DetailsReceived } from "./DetailsReceived";
import { REVENUE_RANGE_OPTIONS, TIMELINE_OPTIONS } from "./formOptions";

function FormSection({ index, title, children }: { index: string; title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-3">
        <span className="font-tabular text-[11px] font-semibold text-[var(--accent-text)]">{index}</span>
        <p className="section-label">{title}</p>
        <div className="h-px flex-1 bg-[var(--hairline)]" />
      </div>
      {children}
    </div>
  );
}

const REQUIRED = {
  fullName: nameProblem,
  email: (v: string) => (/^\S+@\S+\.\S+$/.test(v) ? null : "Enter an email we can reply to."),
  companyName: companyProblem,
};
type Required = keyof typeof REQUIRED;

export function ContactForm() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Partial<Record<Required, string>>>({});
  const [answers, setAnswers] = useState<Answers>(NO_ANSWERS);
  const [answerErrors, setAnswerErrors] = useState<AnswerProblems>({});
  const [agreed, setAgreed] = useState(false);
  const [agreeError, setAgreeError] = useState<string | null>(null);
  const [thanked, setThanked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (submitting) return;
    const form = new FormData(e.currentTarget);
    const found = Object.fromEntries(Object.entries(REQUIRED).map(([k, check]) => [k, check(String(form.get(k) ?? "").trim())]).filter(([, problem]) => problem)) as Partial<Record<Required, string>>;
    const unanswered = answerProblems(answers);
    setErrors(found);
    setAnswerErrors(unanswered);
    setAgreeError(agreed ? null : AGREEMENT_MISSED);
    setError(null);
    const first = (Object.keys(REQUIRED) as Required[]).find((k) => found[k]) ?? ANSWER_FIELDS.find((k) => unanswered[k]) ?? (agreed ? undefined : "agreed");
    if (first) {
      formRef.current?.querySelector<HTMLElement>(`[name=${first}]`)?.focus();
      return;
    }
    setSubmitting(true);

    const body = {
      fullName: String(form.get("fullName") ?? ""),
      email: String(form.get("email") ?? ""),
      phone: String(form.get("phone") ?? ""),
      companyName: String(form.get("companyName") ?? ""),
      ...answers,
      agreed,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      revenueRange: String(form.get("revenueRange") ?? ""),
      biggestProblem: String(form.get("biggestProblem") ?? ""),
      whatTheyWantBuilt: String(form.get("whatTheyWantBuilt") ?? ""),
      timeline: String(form.get("timeline") ?? ""),
      visitId: getVisitId(),
      page: window.location.pathname,
    };

    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error ?? "Something went wrong — try again.");
        setSubmitting(false);
        return;
      }
      rememberLead(payload);
      reportLead(payload.data?.newLead);
      // The thank-you page offers a call.
      if (payload.data?.canBook === false) {
        setThanked(true);
        return;
      }
      router.push("/contact/thank-you");
    } catch {
      setError("Something went wrong — check your connection and try again.");
      setSubmitting(false);
    }
  }

  if (thanked) return <DetailsReceived />;

  const wrong = (k: Required) => ({
    "aria-invalid": Boolean(errors[k]),
    "aria-describedby": errors[k] ? `${k}-error` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      if (errors[k] && !REQUIRED[k](e.target.value.trim())) setErrors((old) => ({ ...old, [k]: undefined }));
    },
  });
  const message = (k: Required) => (errors[k] ? <p id={`${k}-error`} className="lead-error">{errors[k]}</p> : null);

  return (
    // method="post" only matters before hydration: a native submit must never put someone's details in the URL.
    <form ref={formRef} method="post" noValidate onSubmit={handleSubmit} className="flex flex-col gap-5">
      <Card strong className="flex flex-col gap-8">
        <FormSection index="01" title="About You">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Full name" htmlFor="fullName">
              <Input id="fullName" name="fullName" autoComplete="name" required {...wrong("fullName")} />
              {message("fullName")}
            </FormField>
            <FormField label="Email" htmlFor="email">
              <Input id="email" name="email" type="email" autoComplete="email" required {...wrong("email")} />
              {message("email")}
            </FormField>
            <FormField label="Phone" htmlFor="phone">
              <Input id="phone" name="phone" type="tel" />
            </FormField>
          </div>
        </FormSection>

        <FormSection index="02" title="About Your Business">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField label="Company name" htmlFor="companyName">
              <Input id="companyName" name="companyName" autoComplete="organization" required {...wrong("companyName")} />
              {message("companyName")}
            </FormField>
            <FormField label="Annual revenue range" htmlFor="revenueRange">
              <Select id="revenueRange" name="revenueRange" defaultValue="">
                <option value="">Select…</option>
                {REVENUE_RANGE_OPTIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Timeline" htmlFor="timeline">
              <Select id="timeline" name="timeline" defaultValue="">
                <option value="">Select…</option>
                {TIMELINE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <QualifyQuestions
            value={answers}
            errors={answerErrors}
            onChange={(next) => {
              setAnswers(next);
              setAnswerErrors((old) => stillWrong(old, next));
            }}
          />
        </FormSection>

        <FormSection index="03" title="What You Need">
          <div className="flex flex-col gap-4">
            <FormField label="What's your biggest business problem right now?" htmlFor="biggestProblem">
              <Textarea id="biggestProblem" name="biggestProblem" rows={3} />
            </FormField>
            <FormField label="What do you want built?" htmlFor="whatTheyWantBuilt">
              <Textarea id="whatTheyWantBuilt" name="whatTheyWantBuilt" rows={3} />
            </FormField>
          </div>
        </FormSection>
      </Card>

      {error ? <p className="text-[12.5px] text-[var(--red)]">{error}</p> : null}

      <div className="flex flex-col gap-5">
        <AgreementCheckbox
          checked={agreed}
          error={agreeError}
          onChange={(v) => {
            setAgreed(v);
            if (v) setAgreeError(null);
          }}
        />
        <Button type="submit" variant="primary" loading={submitting} className="self-start px-6 py-3 text-[14px]">
          Submit
        </Button>
      </div>
    </form>
  );
}
