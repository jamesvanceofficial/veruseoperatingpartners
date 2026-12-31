"use client";

import { BUSINESS_TYPES, BUSINESS_TYPE_LABELS, NO_ANSWERS, ROLES, ROLE_LABELS, TEAM_SIZES, TEAM_SIZE_LABELS, type AnswerProblems, type Answers, type BusinessType } from "./rules";

function Choices<T extends string>({ name, question, options, labels, value, error, onChange }: { name: string; question: string; options: readonly T[]; labels: Record<T, string>; value: T | null; error?: string; onChange: (v: T) => void }) {
  return (
    <fieldset className="choices" aria-describedby={error ? `${name}-error` : undefined}>
      <legend>{question}</legend>
      <div className="choices-grid">
        {options.map((o) => (
          <label key={o} className="choice">
            <input type="radio" name={name} value={o} checked={value === o} onChange={() => onChange(o)} required />
            <span>{labels[o]}</span>
          </label>
        ))}
      </div>
      {error ? <p id={`${name}-error`} className="lead-error">{error}</p> : null}
    </fieldset>
  );
}

function Field({ prefix, name, label, optional, error, children }: { prefix: string; name: string; label: string; optional?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div className="qualify-field">
      <label htmlFor={`${prefix}-${name}`}>
        {label} {optional ? <span className="font-normal text-[var(--muted)]">(optional)</span> : null}
      </label>
      {children}
      {error ? <p id={`${name}-error`} className="lead-error">{error}</p> : null}
    </div>
  );
}

/** The questions every lead form asks: role and team size (Stage 61), then the kind of business and its website (Stage 62). Someone with no business is only asked their role. */
export function QualifyQuestions({ value, errors, onChange, prefix = "qualify" }: { value: Answers; errors: AnswerProblems; onChange: (v: Answers) => void; /** Its own on a page that shows the questions twice. */ prefix?: string }) {
  const { role, teamSize, businessType, businessTypeOther, website } = value;
  const answers: Answers = { role, teamSize, businessType, businessTypeOther, website };
  const field = (name: keyof AnswerProblems) => ({ id: `${prefix}-${name}`, name, "aria-invalid": Boolean(errors[name]), "aria-describedby": errors[name] ? `${name}-error` : undefined });
  return (
    <>
      <Choices name="role" question="What's your role?" options={ROLES} labels={ROLE_LABELS} value={role} error={errors.role} onChange={(v) => onChange(v === "none" ? { ...NO_ANSWERS, role: v } : { ...answers, role: v })} />
      {role === "none" ? null : (
        <>
          <Choices name="teamSize" question="How many people work in the business?" options={TEAM_SIZES} labels={TEAM_SIZE_LABELS} value={teamSize} error={errors.teamSize} onChange={(v) => onChange({ ...answers, teamSize: v })} />
          <Field prefix={prefix} name="businessType" label="What kind of business is it?" error={errors.businessType}>
            <select {...field("businessType")} className="field-select" required value={businessType ?? ""} onChange={(e) => onChange({ ...answers, businessType: (e.target.value || null) as BusinessType | null })}>
              <option value="">Choose one</option>
              {BUSINESS_TYPES.map((t) => (
                <option key={t} value={t}>
                  {BUSINESS_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </Field>
          {businessType === "other" ? (
            <Field prefix={prefix} name="businessTypeOther" label="Tell us what kind" error={errors.businessTypeOther}>
              <input {...field("businessTypeOther")} type="text" autoComplete="off" maxLength={80} required value={businessTypeOther ?? ""} onChange={(e) => onChange({ ...answers, businessTypeOther: e.target.value })} />
            </Field>
          ) : null}
          <Field prefix={prefix} name="website" label="Website or business Facebook page" optional>
            <input id={`${prefix}-website`} name="website" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" maxLength={300} value={website ?? ""} onChange={(e) => onChange({ ...answers, website: e.target.value })} />
          </Field>
        </>
      )}
    </>
  );
}
