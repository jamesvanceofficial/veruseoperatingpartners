"use client";

import { ROLES, ROLE_LABELS, TEAM_SIZES, TEAM_SIZE_LABELS, type Answers } from "./rules";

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

/** Stage 61: role and team size, as large tap buttons. Someone with no business isn't asked how big it is. */
export function QualifyQuestions({ value, errors, onChange }: { value: Answers; errors: { role?: string; teamSize?: string }; onChange: (v: Answers) => void }) {
  return (
    <>
      <Choices name="role" question="What's your role?" options={ROLES} labels={ROLE_LABELS} value={value.role} error={errors.role} onChange={(role) => onChange({ role, teamSize: role === "none" ? null : value.teamSize })} />
      {value.role === "none" ? null : (
        <Choices name="teamSize" question="How many people work in the business?" options={TEAM_SIZES} labels={TEAM_SIZE_LABELS} value={value.teamSize} error={errors.teamSize} onChange={(teamSize) => onChange({ role: value.role, teamSize })} />
      )}
    </>
  );
}
