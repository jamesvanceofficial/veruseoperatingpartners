"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { carryToAssessment } from "@/modules/assessments/carryLead";
import { rememberLead } from "@/modules/automation/rememberLead";
import { trackAdEvent } from "@/modules/tracking/adTags";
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
  if (name === "fullName") return v ? undefined : "Enter your name.";
  if (name === "companyName") return v ? undefined : "Enter your company's name.";
  if (name === "email") return /^\S+@\S+\.\S+$/.test(v) ? undefined : "Enter an email we can reply to.";
  return v.replace(/\D/g, "").length >= 7 ? undefined : "Enter a phone number we can call.";
}

/**
 * The short hero form. Posts to the existing /api/public/contact with the
 * field names it already accepts ("What is slowing your company down?" is
 * its biggestProblem), so a lead lands in the CRM exactly like one from the
 * full form on /contact. With `then="assessment"` (/start only) it goes
 * straight into the free assessment with the details carried over, instead
 * of the thank-you page.
 */
export function LeadForm({ then }: { then?: "assessment" } = {}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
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
    setErrors(found);
    setFailure(null);
    const first = FIELDS.find((f) => found[f.name]);
    if (first) {
      form.current?.querySelector<HTMLInputElement>(`[name=${first.name}]`)?.focus();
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
          visitId: getVisitId(),
          page: window.location.pathname,
        }),
      });
      if (res.ok) {
        const payload = await res.json().catch(() => null);
        rememberLead(payload);
        trackAdEvent("lead");
        if (then === "assessment" && carryToAssessment(payload, { fullName: value("fullName"), companyName: value("companyName"), email: value("email"), phone: value("phone") })) {
          router.push("/scan");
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
        {then === "assessment" ? "Next: twenty questions, about four minutes. No call needed." : "30-minute call. We tell you what we'd build first."}
      </p>
    </form>
  );
}
