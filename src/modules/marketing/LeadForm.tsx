"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { carryToAssessment } from "@/modules/assessments/carryLead";
import { rememberLead } from "@/modules/automation/rememberLead";
import { QualifyQuestions } from "@/modules/qualify/QualifyQuestions";
import { answerProblems, companyProblem, nameProblem, type Answers } from "@/modules/qualify/rules";
import { reportLead } from "@/modules/tracking/adTags";
import { getVisitId } from "@/modules/tracking/visit";

/** Anchor the hero form carries; links and the phone call bar scroll to it. One form per page. */
export const LEAD_FORM_ID = "lead-form";

type Field = "fullName" | "companyName" | "email" | "phone";

const FIELDS: { name: Field; label: string; type: string; autoComplete: string; inputMode?: "email" | "tel" }[] = [
  { name: "fullName", label: "Your name", type: "text", autoComplete: "name" },
  { name: "companyName", label: "Company", type: "text", autoComplete: "organization" },
  { name: "email", label: "Email", type: "email", autoComplete: "email", inputMode: "email" },
  { name: "phone", label: "Phone", type: "tel", autoComplete: "tel", inputMode: "tel" },
];

function check(name: Field, value: string): string | undefined {
  const v = value.trim();
  if (name === "fullName") return nameProblem(v) ?? undefined;
  if (name === "companyName") return companyProblem(v) ?? undefined;
  if (name === "email") return /^\S+@\S+\.\S+$/.test(v) ? undefined : "Enter an email we can reply to.";
  return v.replace(/\D/g, "").length >= 7 ? undefined : "Enter a phone number we can call.";
}

/**
 * The short hero form. Posts to the existing /api/public/contact with the
 * field names it already accepts ("What is slowing your company down?" is
 * its biggestProblem), so a lead lands in the CRM exactly like one from the
 * full form on /contact. Stage 53: on every page it goes straight into the
 * free assessment with the details carried over (the thank-you page is only
 * the fallback when session storage is blocked).
 */
export function LeadForm() {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [answers, setAnswers] = useState<Answers>({ role: null, teamSize: null });
  const [answerErrors, setAnswerErrors] = useState<{ role?: string; teamSize?: string }>({});
  const [thanked, setThanked] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    const data = new FormData(e.currentTarget);
    const value = (k: string) => String(data.get(k) ?? "").trim();
    const found: Partial<Record<Field, string>> = {};
    for (const f of FIELDS) {
      const problem = check(f.name, value(f.name));
      if (problem) found[f.name] = problem;
    }
    const unanswered = answerProblems(answers.role, answers.teamSize);
    setErrors(found);
    setAnswerErrors(unanswered);
    setFailure(null);
    const first = FIELDS.find((f) => found[f.name]);
    const stopAt = first?.name ?? (unanswered.role ? "role" : unanswered.teamSize ? "teamSize" : null);
    if (stopAt) {
      form.current?.querySelector<HTMLInputElement>(`[name=${stopAt}]`)?.focus();
      return;
    }

    setSending(true);
    try {
      const res = await fetch("/api/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: value("fullName"),
          companyName: value("companyName"),
          email: value("email"),
          phone: value("phone"),
          biggestProblem: value("biggestProblem"),
          role: answers.role,
          teamSize: answers.teamSize,
          visitId: getVisitId(),
          page: window.location.pathname,
        }),
      });
      if (res.ok) {
        const payload = await res.json().catch(() => null);
        const qualified = payload?.data?.qualified;
        // The thank-you page offers a call, so a lead who isn't a fit is never sent there.
        rememberLead(qualified === false ? null : payload);
        reportLead(qualified);
        if (carryToAssessment(payload, { fullName: value("fullName"), companyName: value("companyName"), email: value("email"), phone: value("phone") })) {
          router.push("/scan");
          return;
        }
        if (qualified === false) {
          setThanked(true);
          return;
        }
        router.push("/contact/thank-you");
        return;
      }
      const payload = await res.json().catch(() => ({}));
      setFailure(res.status === 400 && payload.error ? payload.error : "That didn't go through. Please try again in a moment.");
    } catch {
      setFailure("We couldn't reach the server. Check your connection and try again.");
    }
    setSending(false);
  }

  if (thanked) {
    return (
      <div id={LEAD_FORM_ID} role="status" className="lead-form">
        <h2 className="text-[24px] leading-tight sm:text-[28px]">Thank you. We&apos;ve got your details.</h2>
        <p className="text-[16px] leading-relaxed">We appreciate you taking the time to tell us about yourself.</p>
      </div>
    );
  }

  return (
    // method="post" only matters before hydration: a native submit must never put someone's details in the URL.
    <form ref={form} id={LEAD_FORM_ID} method="post" onSubmit={submit} noValidate aria-labelledby="lead-form-title" className="lead-form">
      <h2 id="lead-form-title" className="text-[24px] leading-tight sm:text-[28px]">
        Tell us where to reach you.
      </h2>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 sm:grid-cols-2">
        {FIELDS.map((f) => {
          const error = errors[f.name];
          return (
            <div key={f.name} className="flex flex-col gap-1.5">
              <label htmlFor={`lead-${f.name}`}>{f.label}</label>
              <input
                id={`lead-${f.name}`}
                name={f.name}
                type={f.type}
                inputMode={f.inputMode}
                autoComplete={f.autoComplete}
                required
                aria-invalid={Boolean(error)}
                aria-describedby={error ? `lead-${f.name}-error` : undefined}
                onChange={(e) => {
                  if (error && !check(f.name, e.target.value)) setErrors((all) => ({ ...all, [f.name]: undefined }));
                }}
              />
              {error ? (
                <p id={`lead-${f.name}-error`} className="lead-error">
                  {error}
                </p>
              ) : null}
            </div>
          );
        })}
        <div className="flex flex-col gap-4 sm:col-span-2">
          <QualifyQuestions
            value={answers}
            errors={answerErrors}
            onChange={(next) => {
              setAnswers(next);
              setAnswerErrors((old) => ({ role: next.role ? undefined : old.role, teamSize: next.teamSize ? undefined : old.teamSize }));
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="lead-biggestProblem">
            What is slowing your company down? <span className="font-normal text-[var(--muted-dark)]">(optional)</span>
          </label>
          <input id="lead-biggestProblem" name="biggestProblem" type="text" autoComplete="off" />
        </div>
      </div>
      <div aria-live="assertive">{failure ? <p className="lead-error">{failure}</p> : null}</div>
      <button type="submit" className="btn btn-primary btn-lg w-full" aria-disabled={sending}>
        {sending ? "Sending..." : "Get my free assessment"}
      </button>
      <p className="text-center text-[15px] leading-snug text-[var(--white)]">
        Next: twenty questions, about four minutes. No call needed.
      </p>
    </form>
  );
}
