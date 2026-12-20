import { LinkButton } from "@/shared/ui/LinkButton";
import { BOOK_A_CALL_HREF, FREE_SCAN_HREF } from "../links";

/** `scan` adds the free scan as the second action. Full-bleed accent band: dark text, dark pill button (.mkt-accent re-scopes the button to dark). */
export function CtaBand({ heading, line, scan = false }: { heading: string; line: string; scan?: boolean }) {
  return (
    <section className="mkt-accent">
      <div className="page-container flex flex-col items-start justify-between gap-6 py-14 sm:py-16 lg:flex-row lg:items-center">
        <div className="flex max-w-3xl flex-col gap-3">
          <h2 className="text-balance text-[32px] leading-[1.05] sm:text-[44px]">{heading}</h2>
          <p className="text-[17px] leading-relaxed">{line}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-3">
          <LinkButton href={BOOK_A_CALL_HREF} variant="primary">
            Book a call
          </LinkButton>
          {scan ? (
            <LinkButton href={FREE_SCAN_HREF} variant="secondary">
              Take the free scan
            </LinkButton>
          ) : null}
        </div>
      </div>
    </section>
  );
}
