import Link from "next/link";
import { cn } from "@/shared/ui/cn";
import { LinkButton } from "@/shared/ui/LinkButton";
import { FaqAccordion } from "./FaqAccordion";
import { FaqJsonLd } from "./seo";
import { PlatformShot } from "./home/PlatformShot";
import type { Platform } from "./home/platforms";
import { BOOK_A_CALL_HREF } from "./links";
import { METHOD, SIX_LINES } from "./positioning";

// Stage 42 — the section blocks every public page is built from: colour-
// blocked bands, oversized type, hairline-topped columns.

type Tone = "dark" | "raised" | "light" | "accent";
const TONE: Record<Tone, string | undefined> = { dark: undefined, raised: "bg-[var(--raised)]", light: "mkt-light", accent: "mkt-accent" };

export function Band({ tone = "dark", id, className, children }: { tone?: Tone; id?: string; className?: string; children: React.ReactNode }) {
  return (
    <section id={id} className={TONE[tone]}>
      <div className={cn("page-container flex flex-col gap-10 py-16 sm:gap-12 sm:py-24", className)}>{children}</div>
    </section>
  );
}

export function BandHeading({ title, lead, className }: { title: string; lead?: string; className?: string }) {
  return (
    <div className="flex flex-col gap-5">
      <h2 className={cn("max-w-[22ch] text-balance text-[34px] leading-[1.05] sm:text-[52px]", className)}>{title}</h2>
      {lead ? <p className="max-w-[62ch] text-[17px] leading-relaxed text-[var(--muted)] sm:text-[19px]">{lead}</p> : null}
    </div>
  );
}

/** The inner-page hero: oversized headline and actions, with the page's lead visual beside it (or below it, when `wide`). */
export function PageHero({
  crumb,
  title,
  lead,
  visual,
  wide = false,
  primary = { href: BOOK_A_CALL_HREF, label: "Book a call" },
  secondary,
}: {
  crumb?: { href: string; label: string };
  title: string;
  lead: React.ReactNode;
  visual?: React.ReactNode;
  wide?: boolean;
  primary?: { href: string; label: string } | null;
  secondary?: { href: string; label: string };
}) {
  const text = (
    <div className="flex flex-col gap-6">
      {crumb ? (
        <Link href={crumb.href} className="self-start py-2 text-[15px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--white)]">
          <span aria-hidden="true">&larr; </span>
          {crumb.label}
        </Link>
      ) : null}
      <h1 className={cn("text-balance leading-[0.98] text-[var(--white)]", wide ? "max-w-[18ch] text-[clamp(42px,7.4vw,92px)]" : "text-[clamp(40px,5.4vw,72px)]")}>{title}</h1>
      <p className="max-w-[58ch] text-[17px] leading-relaxed text-[var(--muted)] sm:text-[19px]">{lead}</p>
      {primary ? (
        <div className="flex flex-wrap gap-3">
          <LinkButton href={primary.href} variant="primary">
            {primary.label}
          </LinkButton>
          {secondary ? (
            <LinkButton href={secondary.href} variant="secondary">
              {secondary.label}
            </LinkButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
  return (
    <section>
      <div
        className={cn(
          "page-container pb-16 pt-12 sm:pb-24 sm:pt-20",
          wide ? "flex flex-col gap-12 sm:gap-16" : visual ? "grid grid-cols-1 items-center gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16" : undefined
        )}
      >
        {text}
        {visual ? <div className="min-w-0">{visual}</div> : null}
      </div>
    </section>
  );
}

/** Hairline-topped columns: a title and a short paragraph each. */
export function Columns({ items, cols = 3 }: { items: readonly { title: string; body: string; n?: string }[]; cols?: 2 | 3 | 4 }) {
  return (
    <div className={cn("grid grid-cols-1 gap-10 md:gap-8", cols === 3 ? "md:grid-cols-3" : cols === 4 ? "sm:grid-cols-2 lg:grid-cols-4" : "md:grid-cols-2")}>
      {items.map((c) => (
        <div key={c.title} className="flex flex-col gap-3 border-t border-[var(--hairline-strong)] pt-6">
          {c.n ? <span className="text-[15px] font-semibold text-[var(--muted)]">{c.n}</span> : null}
          <h3 className="text-balance text-[24px] leading-tight">{c.title}</h3>
          <p className="max-w-[58ch] text-[16px] leading-relaxed text-[var(--muted)]">{c.body}</p>
        </div>
      ))}
    </div>
  );
}

/** Find it / Build it / Run it, with page-specific copy where given. */
export function MethodSteps({ find, build, run }: { find?: string; build?: string; run?: string }) {
  const bodies = [find, build, run];
  return (
    <ol className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8">
      {METHOD.map((m, i) => (
        <li key={m.n} className="flex flex-col gap-4 border-t-2 border-current pt-6">
          <h3 className="text-[36px] leading-none sm:text-[46px]">{m.title}</h3>
          <p className="max-w-[46ch] text-[17px] leading-relaxed text-[var(--muted)]">{bodies[i] ?? m.summary}</p>
        </li>
      ))}
    </ol>
  );
}

/** An ordered run of steps: what the AI does, first to last. */
export function StepList({ items }: { items: readonly { title: string; body: string }[] }) {
  return (
    <ol className="flex flex-col">
      {items.map((s, i) => (
        <li key={s.title} className="grid grid-cols-[2.25rem_1fr] gap-x-3 border-t border-[var(--hairline-strong)] py-6 last:pb-0 sm:grid-cols-[3.5rem_1fr]">
          <span className="text-[22px] font-bold leading-tight text-[var(--muted)] sm:text-[24px]" aria-hidden="true">
            {i + 1}
          </span>
          <div className="flex flex-col gap-2">
            <h3 className="text-[22px] leading-tight sm:text-[24px]">{s.title}</h3>
            <p className="max-w-[58ch] text-[16px] leading-relaxed text-[var(--muted)] sm:text-[17px]">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A plain list of links with arrows; `body` is optional. */
export function LinkList({ items }: { items: readonly { href: string; title: string; body?: string }[] }) {
  return (
    <ul className="grid grid-cols-1 gap-x-12 md:grid-cols-2">
      {items.map((l) => (
        <li key={l.href} className="border-t border-[var(--hairline-strong)]">
          <Link href={l.href} className="link-card flex flex-col gap-2 py-5 sm:py-6">
            <span className="text-[21px] font-bold leading-tight tracking-[-0.03em] text-[var(--cream)] sm:text-[24px]">
              {l.title}
              <span className="link-arrow ml-2" aria-hidden="true">
                &rarr;
              </span>
            </span>
            {l.body ? <span className="max-w-[56ch] text-[16px] leading-relaxed text-[var(--muted)]">{l.body}</span> : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** One card that is entirely a link. */
export function LinkCard({ href, title, body, linkLabel, n, featured }: { href: string; title: string; body: string; linkLabel?: string; n?: string; featured?: boolean }) {
  return (
    <Link
      href={href}
      className={cn(
        "link-card flex h-full flex-col gap-4 rounded-[20px] border p-7 sm:p-8",
        featured ? "mkt-accent border-[var(--accent)]" : "border-[var(--hairline)] bg-[var(--surface)]"
      )}
    >
      {n ? <span className="text-[15px] font-semibold text-[var(--muted)]">{n}</span> : null}
      <h3 className="text-balance text-[26px] leading-[1.08] text-[var(--cream)] sm:text-[30px]">{title}</h3>
      <p className="text-[16px] leading-relaxed text-[var(--muted)]">{body}</p>
      <span className="mt-auto pt-2 text-[15px] font-semibold text-[var(--cream)]">
        {linkLabel ?? "Read more"}{" "}
        <span className="link-arrow" aria-hidden="true">
          &rarr;
        </span>
      </span>
    </Link>
  );
}

/** The six lines of business as full cards (Home, Services). */
export function SixLineCards() {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {SIX_LINES.map((l, i) => (
        <li key={l.title}>
          <LinkCard n={l.n} href={l.href} title={l.title} body={l.short} linkLabel={l.linkLabel} featured={i === 0} />
        </li>
      ))}
    </ul>
  );
}

/** The six lines as a compact linked list, for pages whose subject is something else. */
export function SixLinesBand({ tone = "light", title = "One partner, six lines of business.", linked = true }: { tone?: Tone; title?: string; linked?: boolean }) {
  return (
    <Band tone={tone}>
      <BandHeading title={title} />
      <ul className="grid grid-cols-1 gap-x-12 md:grid-cols-2">
        {SIX_LINES.map((l) => {
          const inner = (
            <>
              <span className="text-[21px] font-bold leading-tight tracking-[-0.03em] text-[var(--cream)] sm:text-[24px]">
                {l.title}
                {linked ? (
                  <span className="link-arrow ml-2" aria-hidden="true">
                    &rarr;
                  </span>
                ) : null}
              </span>
              <span className="max-w-[56ch] text-[16px] leading-relaxed text-[var(--muted)]">{l.short}</span>
            </>
          );
          return (
            <li key={l.title} className="border-t border-[var(--hairline-strong)]">
              {linked ? (
                <Link href={l.href} className="link-card flex flex-col gap-2 py-6">
                  {inner}
                </Link>
              ) : (
                <div className="flex flex-col gap-2 py-6">{inner}</div>
              )}
            </li>
          );
        })}
      </ul>
    </Band>
  );
}

/** A platform we built: the real screen and its supplied why / built / does copy, unchanged. */
export function PlatformDetail({ platform: p }: { platform: Platform }) {
  return (
    <>
      <PlatformShot platform={p} />
      <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
        {[
          ["Why", p.why],
          ["What we built", p.built],
          ["What it does", p.does],
        ].map(([heading, body]) => (
          <div key={heading} className="flex flex-col gap-2.5">
            <h3 className="text-[18px] leading-tight">{heading}</h3>
            <p className="text-[16px] leading-relaxed text-[var(--muted)]">{body}</p>
          </div>
        ))}
      </div>
    </>
  );
}

export function CheckList({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-[16px] leading-relaxed text-[var(--cream)]">
          <svg viewBox="0 0 16 16" width="16" height="16" className="mt-[5px] shrink-0" fill="none" stroke="var(--gold)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2.5 8.5 6 12l7.5-8" />
          </svg>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

/** Plain, non-clickable tags. */
export function Tags({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-wrap gap-2.5">
      {items.map((t) => (
        <li key={t} className="rounded-full border border-[var(--hairline-strong)] px-4 py-2 text-[15px] font-medium text-[var(--cream)]">
          {t}
        </li>
      ))}
    </ul>
  );
}

/** FAQ with its FAQPage structured data: the only way a public page should render a FAQ. */
export function FaqBand({ items, title = "Questions owners ask", tone = "light" }: { items: readonly { question: string; answer: string }[]; title?: string; tone?: Tone }) {
  return (
    <Band tone={tone} className="lg:grid lg:grid-cols-[1fr_1.6fr] lg:items-start lg:gap-16">
      <FaqJsonLd items={items} />
      <BandHeading title={title} className="sm:text-[44px]" />
      <FaqAccordion items={items} />
    </Band>
  );
}
