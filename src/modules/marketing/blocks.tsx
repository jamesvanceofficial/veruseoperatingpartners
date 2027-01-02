import Link from "next/link";
import { cn } from "@/shared/ui/cn";
import { LinkButton } from "@/shared/ui/LinkButton";
import { FaqAccordion } from "./FaqAccordion";
import { FaqJsonLd } from "./seo";
import { HeroCompass } from "./HeroCompass";
import { HeroVideo, type HeroVideoFiles } from "./HeroVideo";
import { LeadForm } from "./LeadForm";
import { Photo } from "./Photo";
import { CARD_PHOTOS, METHOD_PHOTOS, SIX_LINE_CARD_PHOTOS, type PhotoKey } from "./photos";
import { hasVideo, PlatformShot } from "./home/PlatformShot";
import type { Platform } from "./home/platforms";
import { caseStudyPath } from "./caseStudies";
import { BOOK_A_CALL_HREF } from "./links";
import { HERO, IDENTITY, METHOD, SIX_LINES } from "./positioning";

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

/**
 * The page hero: oversized headline over the compass. `form` puts the lead
 * form beside it (directly under the lead on phones) and makes it the
 * page's main action; without it the hero carries a Book a call button and
 * an optional `visual`.
 */
export function PageHero({
  crumb,
  label,
  title,
  lead,
  form = false,
  visual,
  secondary,
  video,
}: {
  crumb?: { href: string; label: string };
  /** Only HomeHero sets this: the label above the headline, with the headline sized to fill its column. */
  label?: string;
  title: React.ReactNode;
  lead: React.ReactNode;
  form?: boolean;
  visual?: React.ReactNode;
  secondary?: { href: string; label: string };
  /** Behind everything, in place of the compass. */
  video?: HeroVideoFiles | null;
}) {
  const side = form ? <LeadForm /> : (visual ?? null);
  return (
    <section className="relative overflow-hidden">
      {video ? <HeroVideo files={video} /> : <HeroCompass place={label ? "wide" : form ? "center" : side ? "mid" : "right"} />}
      <div
        className={cn(
          "page-container relative grid grid-cols-1 gap-x-14 gap-y-7 pb-14 pt-8 sm:pb-20 sm:pt-12",
          side !== null && "lg:grid-rows-[auto_1fr] xl:gap-x-20",
          side !== null && (label ? "lg:grid-cols-[1.2fr_1fr] xl:grid-cols-[1.45fr_1fr]" : form ? "lg:grid-cols-[1.1fr_1fr]" : "lg:grid-cols-[1.35fr_1fr]")
        )}
      >
        <div className="flex flex-col gap-5 lg:col-start-1 lg:row-start-1">
          {crumb ? (
            <Link href={crumb.href} className="self-start py-1 text-[15px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--white)]">
              <span aria-hidden="true">&larr; </span>
              {crumb.label}
            </Link>
          ) : null}
          {label ? <p className="section-eyebrow">{label}</p> : null}
          <h1 className={cn("text-balance leading-[0.98] text-[var(--white)]", label ? "hero-headline" : side ? "text-[clamp(38px,5.2vw,72px)]" : "max-w-[16ch] text-[clamp(40px,7vw,92px)]")}>{title}</h1>
          <p className={cn("text-[17px] leading-relaxed text-[color-mix(in_srgb,var(--white)_86%,transparent)] sm:text-[19px]", form ? "max-w-[60ch] lg:max-w-[47ch]" : "max-w-[66ch]")}>{lead}</p>
        </div>
        {side ? <div className="min-w-0 lg:col-start-2 lg:row-span-full">{side}</div> : null}
        {!form || secondary ? (
          <div className="flex flex-wrap items-start gap-3 lg:col-start-1 lg:row-start-2">
            {form ? null : (
              <LinkButton href={BOOK_A_CALL_HREF} variant="primary" className="btn-lg">
                Book a call
              </LinkButton>
            )}
            {secondary ? (
              <LinkButton href={secondary.href} variant="secondary" className={cn("self-start bg-[var(--ground)]", !form && "btn-lg")}>
                {secondary.label}
              </LinkButton>
            ) : null}
          </div>
        ) : null}
      </div>
    </section>
  );
}

/** The opening of Home and /start. The line breaks are fixed (four lines under 768px, three from there up) because `.hero-headline` sizes the type so the longest line fills the column. New words need new breaks and new sizes. */
/** `note` is one extra line under the sub-line (/start). */
export function HomeHero({ secondary, note, video }: { secondary: { href: string; label: string }; note?: string; video?: HeroVideoFiles | null }) {
  return (
    <PageHero
      form
      label={HERO.label}
      title={
        <>
          Your company <br />
          should run <br className="md:hidden" />
          on <br className="hidden md:inline" />
          systems, <br className="md:hidden" />
          not on you.
        </>
      }
      lead={
        note ? (
          <>
            {HERO.subline}
            <span className="mt-3 block font-semibold text-[var(--white)]">{note}</span>
          </>
        ) : (
          HERO.subline
        )
      }
      secondary={secondary}
      video={video}
    />
  );
}

/** The inline call to action used inside a band. */
export function BookACall({ className }: { className?: string }) {
  return (
    <LinkButton href={BOOK_A_CALL_HREF} variant="primary" className={cn("btn-lg self-start", className)}>
      Book a call
    </LinkButton>
  );
}

/** A photograph on one side; a heading and its short points (or anything else) on the other. `flip` puts the photo on the right. With no photo, the text stands alone. */
export function Split({
  photo,
  visual,
  title,
  lead,
  items,
  flip = false,
  tone,
  id,
  cta = false,
  children,
}: {
  photo?: PhotoKey;
  /** In place of `photo`: any other visual, e.g. a real screenshot. */
  visual?: React.ReactNode;
  title: string;
  lead?: string;
  items?: readonly { title: string; body?: string }[];
  flip?: boolean;
  tone?: Tone;
  id?: string;
  cta?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Band tone={tone} id={id} className={photo || visual ? "lg:grid lg:grid-cols-2 lg:items-center lg:gap-16" : undefined}>
      {visual ? (
        <div className={cn(flip && "lg:order-last")}>{visual}</div>
      ) : photo ? (
        <Photo name={photo} className={cn("lg:aspect-auto lg:h-full lg:min-h-[420px]", flip && "lg:order-last")} />
      ) : null}
      <div className={cn("flex flex-col gap-8", !photo && !visual && "max-w-[880px]")}>
        <BandHeading title={title} lead={lead} className="sm:text-[46px]" />
        {items ? (
          <ul className="flex flex-col">
            {items.map((i) => (
              <li key={i.title} className="flex flex-col gap-1.5 border-t border-[var(--hairline-strong)] py-4">
                <h3 className="text-[21px] leading-tight">{i.title}</h3>
                {i.body ? <p className="text-[16px] leading-relaxed text-[var(--muted)]">{i.body}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {children}
        {cta ? <BookACall /> : null}
      </div>
    </Band>
  );
}

/** What an operating partner is: the three locked lines beside a photo. */
export function OperatingPartnerBand({ photo = "owner-leaving", title = "What an operating partner is" }: { photo?: PhotoKey; title?: string }) {
  return (
    <Band tone="accent" className="lg:grid lg:grid-cols-[1.3fr_1fr] lg:items-center lg:gap-16">
      <div className="flex flex-col gap-6">
        <h2 className="text-[19px] leading-tight !tracking-[-0.01em] sm:text-[22px]">{title}</h2>
        <div className="flex flex-col gap-5 text-[25px] font-bold leading-[1.12] tracking-[-0.03em] sm:text-[36px]">
          {IDENTITY.whatItIs.map((line) => (
            <p key={line} className="text-pretty">
              {line}
            </p>
          ))}
        </div>
        <BookACall className="mt-2" />
      </div>
      <Photo name={photo} />
    </Band>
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

/** We build it / We fix it / You run it, each with its photo, and page-specific copy where given. `photos` replaces METHOD_PHOTOS where a page already shows one of them. */
export function MethodSteps({ build, fix, run, photos = METHOD_PHOTOS }: { build?: string; fix?: string; run?: string; photos?: readonly [PhotoKey, PhotoKey, PhotoKey] }) {
  const bodies = [build, fix, run];
  return (
    <ol className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8">
      {METHOD.map((m, i) => (
        <li key={m.n} className="flex flex-col gap-4">
          <Photo name={photos[i]} sizes="(min-width: 768px) 400px, 100vw" className="aspect-[3/2]" />
          <h3 className="pt-1 text-[32px] leading-none sm:text-[40px]">{m.title}</h3>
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
export function LinkList({ items, cols = 2 }: { cols?: 1 | 2; items: readonly { href: string; title: string; body?: string }[] }) {
  return (
    <ul className={cn("grid grid-cols-1 gap-x-12", cols === 2 && "md:grid-cols-2")}>
      {items.map((l) => (
        <li key={l.href} className="border-t border-[var(--hairline-strong)]">
          <Link href={l.href} className="link-card flex flex-col gap-2 py-5 sm:py-6">
            <span className="text-[21px] font-bold leading-tight tracking-[-0.03em] text-[var(--text)] sm:text-[24px]">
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

/** One card that is entirely a link, with the photo its page has in CARD_PHOTOS. */
export function LinkCard({ href, title, body, linkLabel, featured, photos = CARD_PHOTOS }: { href: string; title: string; body: string; linkLabel?: string; featured?: boolean; photos?: Record<string, PhotoKey> }) {
  const photo = photos[href];
  return (
    <Link
      href={href}
      className={cn(
        "link-card flex h-full flex-col overflow-hidden rounded-[20px] border",
        featured ? "mkt-accent border-[var(--accent)]" : "border-[var(--hairline)] bg-[var(--surface)]"
      )}
    >
      {photo ? <Photo name={photo} decorative sizes="(min-width: 640px) 440px, 100vw" className="aspect-[16/9] rounded-none" /> : null}
      <span className="flex flex-1 flex-col gap-3 p-6 sm:p-7">
        <h3 className="text-balance text-[25px] leading-[1.08] text-[var(--text)] sm:text-[28px]">{title}</h3>
        <span className="text-[16px] leading-relaxed text-[var(--muted)]">{body}</span>
        <span className="mt-auto pt-2 text-[15px] font-semibold text-[var(--text)]">
          {linkLabel ?? "Read more"}{" "}
          <span className="link-arrow" aria-hidden="true">
            &rarr;
          </span>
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
          <LinkCard href={l.href} title={l.title} body={l.short} linkLabel={l.linkLabel} featured={i === 0} photos={SIX_LINE_CARD_PHOTOS} />
        </li>
      ))}
    </ul>
  );
}

/** The six lines by name beside a photo, for pages whose subject is something else. */
export function SixLinesBand({
  tone = "light",
  title = "One partner, six lines of business.",
  linked = true,
  photo = "six-lines-hub",
}: {
  tone?: Tone;
  title?: string;
  linked?: boolean;
  photo?: PhotoKey;
}) {
  return (
    <Split tone={tone} title={title} photo={photo} flip cta>
      <ul className="flex flex-col">
        {SIX_LINES.map((l) => (
          <li key={l.title} className="border-t border-[var(--hairline-strong)] text-[20px] font-bold leading-tight tracking-[-0.03em] text-[var(--text)] sm:text-[23px]">
            {linked ? (
              <Link href={l.href} className="link-card block py-4">
                {l.title}
                <span className="link-arrow ml-2" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            ) : (
              <span className="block py-4">{l.title}</span>
            )}
          </li>
        ))}
      </ul>
    </Split>
  );
}

/** The link from a platform shown as proof to its own case study. */
export function CaseStudyLink({ platform: p }: { platform: Platform }) {
  return (
    <Link href={caseStudyPath(p.slug)} className="self-start py-1 text-[17px] font-semibold underline underline-offset-4">
      Read the {p.name} case study
    </Link>
  );
}

/** A platform we built: the real screen and its supplied why / built / does copy, unchanged. */
export function PlatformDetail({ platform: p }: { platform: Platform }) {
  return (
    <>
      <PlatformShot platform={p} />
      <dl className="flex flex-col">
        {[
          ["Why", p.why],
          ["What we built", p.built],
          ["What it does", p.does],
        ].map(([heading, body]) => (
          <div key={heading} className="grid grid-cols-1 gap-x-8 gap-y-1 border-t border-[var(--hairline-strong)] py-4 md:grid-cols-[11rem_1fr]">
            <dt className="text-[18px] font-bold leading-relaxed">{heading}</dt>
            <dd className="max-w-[104ch] text-[17px] leading-relaxed text-[var(--muted)]">{body}</dd>
          </div>
        ))}
      </dl>
      <CaseStudyLink platform={p} />
    </>
  );
}

/** A platform beside a short heading: side by side for a recording, full width for a still (its detail is too small at half width). */
export function PlatformBand({ platform: p, title, note, tone = "raised", linked = true }: { platform: Platform; title: string; note: string; tone?: Tone; linked?: boolean }) {
  const video = hasVideo(p.slug);
  return (
    <Band tone={tone} className={video ? "lg:grid lg:grid-cols-[1.45fr_1fr] lg:items-center lg:gap-14" : undefined}>
      <div className={cn("flex flex-col gap-6", video && "order-last")}>
        <BandHeading title={title} lead={note} className="sm:text-[42px]" />
        {linked ? (
          <CaseStudyLink platform={p} />
        ) : null}
        <BookACall />
      </div>
      <PlatformShot platform={p} />
    </Band>
  );
}

/** Short statements, one to a line, set larger than body text. */
export function Points({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-col">
      {items.map((item) => (
        <li key={item} className="text-pretty border-t border-[var(--hairline-strong)] py-4 text-[19px] font-medium leading-snug text-[var(--text)] sm:text-[21px]">
          {item}
        </li>
      ))}
    </ul>
  );
}

/** A closing section that carries the lead form, over the hero compass, for pages whose hero has no form. Still one form per page. */
export function FormBand({ title, line, linksTitle, links }: { title: string; line: string; linksTitle: string; links: readonly { href: string; label: string }[] }) {
  return (
    <section className="relative overflow-hidden border-t border-[var(--hairline)]">
      <HeroCompass place="center" />
      <div className="page-container relative grid grid-cols-1 gap-x-14 gap-y-8 py-16 sm:py-24 lg:grid-cols-[1.1fr_1fr] lg:grid-rows-[auto_1fr] xl:gap-x-20">
        <div className="flex flex-col gap-5">
          <h2 className="max-w-[12ch] text-balance text-[44px] leading-[0.98] sm:text-[64px]">{title}</h2>
          <p className="max-w-[40ch] text-balance text-[19px] leading-snug text-[color-mix(in_srgb,var(--white)_86%,transparent)]">{line}</p>
        </div>
        <div className="min-w-0 lg:col-start-2 lg:row-span-full">
          <LeadForm />
        </div>
        <nav aria-label={linksTitle} className="flex flex-col gap-2 lg:col-start-1 lg:row-start-2 lg:justify-end">
          <p className="text-[16px] text-[var(--muted)]">{linksTitle}</p>
          <ul className="flex flex-wrap gap-x-6 gap-y-1">
            {links.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="block py-2 text-[17px] font-semibold underline underline-offset-4">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </section>
  );
}

export function CheckList({ items }: { items: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-[16px] leading-relaxed text-[var(--text)]">
          <svg viewBox="0 0 16 16" width="16" height="16" className="mt-[5px] shrink-0" fill="none" stroke="var(--mark)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
        <li key={t} className="rounded-full border border-[var(--hairline-strong)] px-4 py-2 text-[15px] font-medium text-[var(--text)]">
          {t}
        </li>
      ))}
    </ul>
  );
}

/** FAQ with its FAQPage structured data: the only way a public page should render a FAQ. */
export function FaqBand({ items, photo, title = "Questions owners ask", tone = "light" }: { items: readonly { question: string; answer: string }[]; photo: PhotoKey; title?: string; tone?: Tone }) {
  return (
    <Band tone={tone} className="lg:grid lg:grid-cols-[1fr_1.5fr] lg:items-start lg:gap-16">
      <FaqJsonLd items={items} />
      <div className="flex flex-col gap-8">
        <BandHeading title={title} className="sm:text-[44px]" />
        <Photo name={photo} sizes="(min-width: 1024px) 460px, 100vw" />
        <BookACall />
      </div>
      <FaqAccordion items={items} />
    </Band>
  );
}
