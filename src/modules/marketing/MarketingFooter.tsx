import { CurrentYear } from "./CurrentYear";
import Link from "next/link";
import { CompassMark } from "@/shared/ui/CompassMark";
import { CASE_STUDIES } from "./caseStudies";
import { BOOK_A_CALL_HREF, FREE_SCAN_HREF } from "./links";
import { IDENTITY, SITE_ADDRESS, SIX_LINES } from "./positioning";
import { AI_PAGES } from "./servicePages";

const COMPANY_LINKS = [
  { href: "/what-we-do", label: "What we do" },
  { href: "/services", label: "Services" },
  { href: "/builds", label: "Build packages" },
  { href: "/case-studies", label: "All case studies" },
  { href: "/about", label: "About" },
];

const START_LINKS = [
  { href: BOOK_A_CALL_HREF, label: "Book a call" },
  { href: FREE_SCAN_HREF, label: "Free assessment" },
  { href: "/the-assessment", label: "Full Business Assessment" },
  { href: "/login", label: "Client log in" },
];

/** The six lines of business, straight from positioning.ts; SEO gets its own link since it shares a line with social media. */
const LINE_LINKS = SIX_LINES.flatMap((l) =>
  l.href === "/services/social-media"
    ? [
        { href: l.href, label: "Social media" },
        { href: "/services/seo", label: "SEO" },
      ]
    : [{ href: l.href, label: l.title }]
);

const STUDY_LINKS = CASE_STUDIES.map((c) => ({ href: c.path, label: c.client }));

const AI_LINKS = AI_PAGES.map((p) => ({ href: p.path, label: p.name }));

function LinkColumn({ title, links }: { title: string; links: { href: string; label: string }[] }) {
  return (
    <nav aria-label={title} className="flex flex-col gap-1">
      <p className="mono-label mb-2">{title}</p>
      {links.map((l) => (
        <Link key={l.label} href={l.href} className="py-1.5 text-[15px] text-[var(--muted)] transition-colors hover:text-[var(--white)]">
          {l.label}
        </Link>
      ))}
    </nav>
  );
}

/** Also under /start and /scan, which have no other links. */
export function LegalLinks() {
  return (
    <nav aria-label="Legal" className="flex gap-5">
      {[["/terms", "Terms"], ["/privacy", "Privacy Policy"]].map(([href, label]) => (
        <a key={href} href={href} className="py-2.5 underline-offset-4 hover:text-[var(--white)] hover:underline">
          {label}
        </a>
      ))}
    </nav>
  );
}

export function MarketingFooter() {
  return (
    <footer className="no-print border-t border-[var(--hairline)] bg-[var(--ground)] py-14">
      <div className="page-container flex flex-col gap-12">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1.6fr_1.1fr_1.25fr_1fr_0.9fr_0.85fr] xl:gap-8">
          <div className="flex flex-col gap-4">
            <span className="flex items-center gap-3">
              <CompassMark className="h-9 w-9" />
              <span className="text-[15px] font-bold tracking-[0.14em] text-[var(--white)]">VERUS OPERATING PARTNERS</span>
            </span>
            <p className="max-w-[34ch] text-[15px] leading-relaxed text-[var(--white)]">{IDENTITY.role}</p>
            <address className="flex flex-col gap-1 text-[14px] not-italic leading-relaxed text-[var(--muted)]">
              <span>{SITE_ADDRESS}</span>
              <span>{IDENTITY.delivery}</span>
            </address>
          </div>
          <LinkColumn title="Six lines" links={LINE_LINKS} />
          <LinkColumn title="AI" links={AI_LINKS} />
          <LinkColumn title="Case studies" links={STUDY_LINKS} />
          <LinkColumn title="Company" links={COMPANY_LINKS} />
          <LinkColumn title="Get started" links={START_LINKS} />
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-[13px] text-[var(--muted)]">
          <p>&copy; <CurrentYear /> VERUS OPERATING PARTNERS LLC</p>
          <LegalLinks />
        </div>
      </div>
    </footer>
  );
}
