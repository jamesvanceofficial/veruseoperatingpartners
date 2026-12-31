"use client";

import { useState } from "react";
import { AgreementCheckbox } from "@/modules/qualify/AgreementCheckbox";
import { AGREEMENT_MISSED } from "@/modules/qualify/consent";
import { QualifyQuestions } from "@/modules/qualify/QualifyQuestions";
import { answerProblems, companyProblem, nameProblem, NO_ANSWERS, stillWrong, type AnswerProblems, type Answers } from "@/modules/qualify/rules";

const FIELDS = [
  { key: "fullName", label: "Your name", type: "text", autoComplete: "name" },
  { key: "companyName", label: "Your company", type: "text", autoComplete: "organization" },
  { key: "email", label: "Email", type: "email", autoComplete: "email" },
  { key: "phone", label: "Phone", type: "tel", autoComplete: "tel" },
] as const;
type Key = (typeof FIELDS)[number]["key"];

/** The same details, questions and agreement as every lead form. `onSend` gives back what went wrong, or null. */
export function ChatDetailsForm({ onSend }: { onSend: (details: Record<string, unknown>) => Promise<string | null> }) {
  const [values, setValues] = useState<Record<Key, string>>({ fullName: "", companyName: "", email: "", phone: "" });
  const [answers, setAnswers] = useState<Answers>(NO_ANSWERS);
  const [agreed, setAgreed] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Key | "agreed", string>>>({});
  const [missing, setMissing] = useState<AnswerProblems>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const noBusiness = answers.role === "none";

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const found: typeof errors = {};
    const name = nameProblem(values.fullName);
    const company = noBusiness ? null : companyProblem(values.companyName);
    if (name) found.fullName = name;
    if (company) found.companyName = company;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) found.email = "Please check your email address.";
    if (!agreed) found.agreed = AGREEMENT_MISSED;
    const unanswered = answerProblems(answers);
    setErrors(found);
    setMissing(unanswered);
    setFailure(null);
    if (Object.keys(found).length || Object.keys(unanswered).length) {
      const first = [...Object.keys(found).filter((k) => k !== "agreed"), ...Object.keys(unanswered), ...(found.agreed ? ["agreed"] : [])][0];
      e.currentTarget.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    setSending(true);
    const problem = await onSend({ ...values, companyName: values.companyName.trim() || (noBusiness ? "No business" : ""), ...answers, agreed });
    setSending(false);
    setFailure(problem);
  }

  return (
    <form className="lead-form chat-form" noValidate onSubmit={submit} aria-label="Your details">
      {FIELDS.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <label htmlFor={`chat-${f.key}`}>
            {f.label} {f.key === "phone" ? <span className="font-normal text-[var(--muted)]">(optional)</span> : null}
          </label>
          <input
            id={`chat-${f.key}`}
            name={f.key}
            type={f.type}
            autoComplete={f.autoComplete}
            maxLength={200}
            value={values[f.key]}
            aria-invalid={Boolean(errors[f.key])}
            aria-describedby={errors[f.key] ? `chat-${f.key}-error` : undefined}
            onChange={(e) => {
              setValues((v) => ({ ...v, [f.key]: e.target.value }));
              setErrors((v) => ({ ...v, [f.key]: undefined }));
            }}
          />
          {errors[f.key] ? (
            <p id={`chat-${f.key}-error`} className="lead-error">
              {errors[f.key]}
            </p>
          ) : null}
        </div>
      ))}
      <QualifyQuestions
        prefix="chat-qualify"
        value={answers}
        errors={missing}
        onChange={(v) => {
          setAnswers(v);
          setMissing((m) => stillWrong(m, v));
        }}
      />
      <AgreementCheckbox
        id="chat-agreed"
        checked={agreed}
        error={errors.agreed}
        onChange={(v) => {
          setAgreed(v);
          if (v) setErrors((x) => ({ ...x, agreed: undefined }));
        }}
      />
      {failure ? (
        <p className="lead-error" role="alert">
          {failure}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary w-full" disabled={sending}>
        {sending ? "Sending..." : "Send my details"}
      </button>
    </form>
  );
}
