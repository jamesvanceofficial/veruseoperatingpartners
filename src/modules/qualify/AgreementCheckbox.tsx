"use client";

import { AGREEMENT, AGREEMENT_LINKS, AGREEMENT_NOTE } from "./consent";

const PARTS = AGREEMENT.split(/(Terms|Privacy Policy)/);

/** The one agreement above every lead form's button. Starts unticked, and the form can't be sent without it. */
export function AgreementCheckbox({ checked, error, onChange, id = "agreed" }: { checked: boolean; error?: string | null; onChange: (v: boolean) => void; id?: string }) {
  return (
    <div className="agreement">
      <label htmlFor={id}>
        <input id={id} name="agreed" type="checkbox" required checked={checked} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-error ${id}-note` : `${id}-note`} onChange={(e) => onChange(e.target.checked)} />
        <span>
          {PARTS.map((part, i) =>
            part in AGREEMENT_LINKS ? (
              <a key={i} href={AGREEMENT_LINKS[part as keyof typeof AGREEMENT_LINKS]} target="_blank" rel="noopener">
                {part}
              </a>
            ) : (
              part
            )
          )}
        </span>
      </label>
      {error ? (
        <p id={`${id}-error`} className="lead-error">
          {error}
        </p>
      ) : null}
      <p id={`${id}-note`} className="agreement-note">
        {AGREEMENT_NOTE}
      </p>
    </div>
  );
}
