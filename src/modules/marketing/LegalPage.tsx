import { SITE_ADDRESS } from "./positioning";

/** On the verified domain. */
export const LEGAL_EMAIL = "james@verusoperatingpartners.com";
export const LEGAL_UPDATED = "December 31, 2026";

export type LegalSection = { title: string; body: (string | string[])[] };

/** Terms and Privacy: plain text in one readable column. */
export function LegalPage({ title, lead, sections }: { title: string; lead: string; sections: LegalSection[] }) {
  return (
    <section className="page-container py-12 sm:py-16">
      <article className="mx-auto flex max-w-[720px] flex-col gap-9">
        <header className="flex flex-col gap-4">
          <h1 className="text-[40px] leading-[1.05] sm:text-[52px]">{title}</h1>
          <p className="text-[15px] text-[var(--muted)]">Last updated: {LEGAL_UPDATED}</p>
          <p className="text-[18px] leading-relaxed text-[var(--white)]">{lead}</p>
        </header>
        {sections.map((s) => (
          <section key={s.title} className="flex flex-col gap-3">
            <h2 className="text-[24px] leading-tight">{s.title}</h2>
            {s.body.map((b, i) =>
              Array.isArray(b) ? (
                <ul key={i} className="flex list-disc flex-col gap-2 pl-5 text-[16px] leading-relaxed text-[var(--muted)]">
                  {b.map((li) => (
                    <li key={li}>{li}</li>
                  ))}
                </ul>
              ) : (
                <p key={i} className="text-[16px] leading-relaxed text-[var(--muted)]">
                  {b}
                </p>
              )
            )}
          </section>
        ))}
        <section className="flex flex-col gap-3 border-t border-[var(--hairline)] pt-8">
          <h2 className="text-[24px] leading-tight">How to reach us</h2>
          <address className="flex flex-col gap-1 text-[16px] not-italic leading-relaxed text-[var(--muted)]">
            <span className="text-[var(--white)]">VERUS Operating Partners LLC</span>
            <span>{SITE_ADDRESS}</span>
            <a href={`mailto:${LEGAL_EMAIL}`} className="self-start underline underline-offset-4 hover:text-[var(--white)]">
              {LEGAL_EMAIL}
            </a>
          </address>
        </section>
      </article>
    </section>
  );
}
