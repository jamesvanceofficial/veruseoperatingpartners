import { CompassRose } from "@/shared/ui/CompassRose";
import { LinkButton } from "@/shared/ui/LinkButton";
import { BOOK_A_CALL_HREF, FREE_ASSESSMENT_LABEL, FREE_SCAN_HREF } from "../links";

/** Full-bleed accent band: oversized dark text, large dark pill button (.mkt-accent re-scopes it) and the compass in black. `scan` adds the free assessment as the second action. */
export function CtaBand({ heading, line, scan = false }: { heading: string; line: string; scan?: boolean }) {
  return (
    <section className="mkt-accent relative overflow-hidden">
      <div className="cta-compass" data-visual aria-hidden="true">
        <CompassRose className="compass-spin-slow h-full w-full" litOpacity={1} shadowOpacity={0.55} ringOpacity={0.7} />
      </div>
      <div className="page-container relative flex flex-col items-start gap-8 py-16 sm:py-24">
        <div className="flex max-w-[780px] flex-col gap-4">
          <h2 className="text-balance text-[44px] leading-[0.98] sm:text-[68px]">{heading}</h2>
          <p className="max-w-[46ch] text-[19px] leading-snug sm:text-[23px]">{line}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <LinkButton href={BOOK_A_CALL_HREF} variant="primary" className="btn-lg">
            Book a call
          </LinkButton>
          {scan ? (
            <LinkButton href={FREE_SCAN_HREF} variant="secondary" className="btn-lg">
              {FREE_ASSESSMENT_LABEL}
            </LinkButton>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** The mid-page band, same on every page that needs one. */
export function MidCta() {
  return <CtaBand heading="Tell us what you want built." line="30-minute call. We tell you what we'd build first." />;
}
