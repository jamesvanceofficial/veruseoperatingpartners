import { THE_LINE } from "@/modules/marketing/positioning";
import Link from "next/link";
import { LinkButton } from "@/shared/ui/LinkButton";
import { BOOK_A_CALL_HREF, FREE_SCAN_HREF } from "@/modules/marketing/links";
import { Band, BandHeading, BookACall, CaseStudyLink, MethodSteps, OperatingPartnerBand, HomeHero, SixLineCards, Split } from "@/modules/marketing/blocks";
import { hasVideo, PlatformShot } from "@/modules/marketing/home/PlatformShot";
import { Photo } from "@/modules/marketing/Photo";
import { Marquee } from "@/modules/marketing/home/Marquee";
import { CtaBand, MidCta } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import type { PhotoKey } from "@/modules/marketing/photos";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { pageMetadata } from "@/modules/marketing/seo";
import { AI_USE_CASE_PAGES } from "@/modules/marketing/servicePages";

export const metadata = pageMetadata({
  title: "Operating Partner for Owner-Run Companies | VERUS",
  description:
    "VERUS is the operating partner for owner-run companies. We build the AI, systems and processes you run on, then run your ads, social and staffing.",
  path: "/",
});

const HOW_WE_HELP: { title: string; body: string; photo: PhotoKey }[] = [
  {
    title: "Everything goes through me.",
    body: "We move those decisions into a system with rules, so the business runs when you're not in it.",
    photo: "owner-night",
  },
  {
    title: "I don't trust my own numbers.",
    body: "We put jobs, payroll and billing on one record, so cost, profit and what's owed stop being opinions.",
    photo: "paperwork-handled",
  },
  {
    title: "We grew and it broke.",
    body: "What worked at ten people collapses at forty. We rebuild the operating layer underneath.",
    photo: "dispatch-map",
  },
  {
    title: "My people are doing robot work.",
    body: "We automate the repeatable parts and document the rest, so a new hire is useful in a week.",
    photo: "manual-entry",
  },
];

const NEXT_STEPS = [
  { n: 1, title: "Book a 30-minute call", body: "You describe what's breaking. We tell you what we'd build first and roughly what it costs." },
  {
    n: 2,
    title: "We scope the first build",
    body: "A written proposal for the one bottleneck worth fixing now: what, how long and what it costs.",
  },
  {
    n: 3,
    title: "We build it and fix it. You run it.",
    body: "Work starts within days, not quarters. Once live, a monthly plan keeps it maintained and growing.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      <HomeHero secondary={{ href: "#what-we-do", label: "See what we do" }} />

      {/* THE THREE RECORDINGS */}
      <section id="see-it-running" className="bg-[var(--raised)]">
        <div className="page-container flex flex-col gap-8 py-12 sm:py-16">
          <div className="flex flex-wrap items-center justify-between gap-5">
            <h2 className="text-[34px] leading-[1.05] sm:text-[52px]">See it running</h2>
            <div className="hidden sm:block">
              <BookACall />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {PLATFORMS.filter((p) => hasVideo(p.slug)).map((p) => (
              <PlatformShot key={p.slug} platform={p} />
            ))}
          </div>
        </div>
      </section>

      {/* One example piece of work moving through a system */}
      <Band className="sm:py-20">
        <BandHeading title="One job, start to finish." />
        <SystemInMotion scenario="home" />
      </Band>

      <OperatingPartnerBand />

      <Band id="what-we-do">
        <BandHeading title="Six lines of work, run as one." lead="Any industry. Nationwide, delivered remotely." />
        <SixLineCards />
        <BookACall />
      </Band>

      {/* The short version of the /ai section */}
      <Split tone="raised" id="ai-jobs" photo="after-hours-call" title="What AI can take off your plate" cta>
        <ul className="flex flex-col">
          {[...AI_USE_CASE_PAGES.map((p) => ({ href: p.path, title: p.name })), { href: "/ai", title: "All the AI we build" }].map((l) => (
            <li key={l.href} className="border-t border-[var(--hairline-strong)]">
              <Link href={l.href} className="link-card block py-3.5 text-[20px] font-bold leading-tight tracking-[-0.03em] text-[var(--text)] sm:text-[22px]">
                {l.title}
                <span className="link-arrow ml-2" aria-hidden="true">
                  &rarr;
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </Split>

      {/* WE BUILD IT / WE FIX IT / YOU RUN IT */}
      <Band tone="light" id="how-it-works">
        <BandHeading title={THE_LINE} />
        <MethodSteps />
      </Band>

      <MidCta />

      {/* WHAT WE'VE BUILT */}
      <section id="built" className="flex flex-col">
        <div className="page-container flex flex-col gap-4 pb-10 pt-20 sm:pt-28">
          <h2 className="max-w-[18ch] text-[36px] leading-[1.02] sm:text-[60px]">Six platforms we built, live right now.</h2>
          <p className="max-w-[62ch] text-[17px] leading-relaxed text-[var(--muted-dark)] sm:text-[19px]">
            These are the real screens, in businesses that depend on them to dispatch work, pay people and get paid.
          </p>
        </div>
        <Marquee items={PLATFORMS.map((p) => p.name)} />
      </section>

      {/* SIX PLATFORM ROWS — alternating dark / light, starting dark */}
      {PLATFORMS.map((p, i) => (
        <section key={p.slug} id={p.slug} className={i % 2 === 1 ? "mkt-light" : undefined} aria-labelledby={`${p.slug}-name`}>
          <div className="page-container flex flex-col gap-8 py-16 sm:py-20">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
              <span className="text-[17px] font-semibold text-[var(--muted)]">{String(i + 1).padStart(2, "0")}</span>
              <h3 id={`${p.slug}-name`} className="text-[32px] leading-none sm:text-[42px]">
                {p.name}
              </h3>
              <span className="inline-flex items-center rounded-full bg-[var(--accent)] px-3 py-1 text-[13px] font-semibold text-[#08090b]">{p.status}</span>
            </div>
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
            <div className="flex flex-wrap items-center gap-x-8 gap-y-4">
              <BookACall />
              <CaseStudyLink platform={p} />
            </div>
          </div>
        </section>
      ))}

      {/* HOW WE HELP YOU */}
      <section id="how-we-help" className="border-t border-[var(--hairline)]">
        <div className="page-container flex flex-col gap-12 py-20 sm:py-28">
          <div className="flex flex-col gap-4">
            <h2 className="max-w-[18ch] text-[36px] leading-[1.02] sm:text-[60px]">Which one of these is your company?</h2>
            <p className="max-w-[60ch] text-[17px] leading-relaxed text-[var(--muted-dark)] sm:text-[19px]">
              If you recognise yourself in one of these, we have already built the fix for somebody else.
            </p>
            <BookACall className="mt-2" />
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {HOW_WE_HELP.map((c) => (
              <div key={c.title} className="overflow-hidden rounded-[20px] border border-[var(--hairline)] bg-[var(--raised)]">
                <Photo name={c.photo} className="aspect-[16/8] rounded-none" />
                <div className="flex flex-col gap-3 p-7 sm:p-8">
                  <h3 className="text-[26px] leading-tight text-[var(--accent)] sm:text-[30px]">&ldquo;{c.title}&rdquo;</h3>
                  <p className="text-[17px] leading-relaxed text-[var(--muted-dark)]">{c.body}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* WHAT HAPPENS NEXT — light */}
      <section id="next-steps" className="mkt-light">
        <div className="page-container grid grid-cols-1 gap-12 py-20 sm:py-24 lg:grid-cols-2 lg:items-center lg:gap-16">
          <Photo name="appointment-confirmed" className="lg:aspect-auto lg:h-full lg:min-h-[420px]" />
          <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-4">
            <h2 className="text-[36px] leading-[1.02] sm:text-[52px]">What happens next.</h2>
            <p className="text-[17px] leading-relaxed text-[var(--muted)] sm:text-[19px]">Three steps, and you can stop after any of them.</p>
          </div>
          <ol className="flex flex-col gap-6">
            {NEXT_STEPS.map((s) => (
              <li key={s.n} className="grid grid-cols-[3rem_1fr] gap-x-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[18px] font-bold text-[#08090b]" aria-hidden="true">
                  {s.n}
                </span>
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-[23px] leading-tight">
                    <span className="sr-only">Step {s.n}: </span>
                    {s.title}
                  </h3>
                  <p className="text-[16px] leading-relaxed text-[var(--muted)]">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <LinkButton href={BOOK_A_CALL_HREF} variant="primary">
                Book a call
              </LinkButton>
              <LinkButton href={FREE_SCAN_HREF} variant="secondary">
                Not ready? Get your free assessment
              </LinkButton>
            </div>
            <p className="text-[15px] text-[var(--muted)]">30 minutes. If it&apos;s not a fit, we&apos;ll tell you on the call.</p>
          </div>
          </div>
        </div>
      </section>

      {/* FREE ASSESSMENT — dark */}
      <section id="free-scan">
        <div className="page-container grid grid-cols-1 items-center gap-12 py-20 sm:py-28 lg:grid-cols-2">
          <div className="flex flex-col gap-5">
            <h2 className="text-[36px] leading-[1.02] sm:text-[52px]">Not ready to talk? Find out where you stand.</h2>
            <p className="max-w-[54ch] text-[17px] leading-relaxed text-[var(--muted-dark)]">
              Twenty questions, about four minutes. You get a score and your top three bottlenecks. Nothing to pay, no call required.
            </p>
            <div>
              <LinkButton href={FREE_SCAN_HREF} variant="primary">
                Get your free assessment
              </LinkButton>
            </div>
          </div>
          <div className="h-[360px] overflow-hidden rounded-[20px] border border-[var(--hairline-strong)] bg-[var(--raised)] sm:h-[460px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/product/report-screenshot.webp"
              alt="An example VERUS report for a demo company, showing an overall score, the scale and the score for each part of the business"
              width={1400}
              height={1931}
              loading="lazy"
              decoding="async"
              className="h-full w-full object-cover object-top"
            />
          </div>
        </div>
      </section>

      <CtaBand heading="Stop running the company from your phone." line="One call. We'll tell you what we'd build first and what it would take." />
    </div>
  );
}
