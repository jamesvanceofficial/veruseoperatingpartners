import { IDENTITY, THE_LINE } from "@/modules/marketing/positioning";
import Link from "next/link";
import { LinkButton } from "@/shared/ui/LinkButton";
import { FREE_ASSESSMENT_LABEL, FREE_SCAN_HREF } from "@/modules/marketing/links";
import { Band, BandHeading, BookACall, CaseStudyLink, HomeHero, SixLineCards } from "@/modules/marketing/blocks";
import { heroVideoFiles } from "@/modules/marketing/heroVideoFiles";
import { hasVideo, PlatformShot } from "@/modules/marketing/home/PlatformShot";
import { Photo } from "@/modules/marketing/Photo";
import { Marquee } from "@/modules/marketing/home/Marquee";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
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

/** The method and the first call as one run of three steps. */
const STEPS: { title: string; body: string; photo: PhotoKey }[] = [
  {
    title: "Book a 30-minute call",
    body: "You describe what's breaking. We tell you what we'd build first and roughly what it costs.",
    photo: "owner-chaos",
  },
  {
    title: "We scope it, build it and fix it",
    body: "A written proposal for the one bottleneck worth fixing now: what, how long and what it costs. Work starts within days, not quarters.",
    photo: "partner-meeting",
  },
  {
    title: "You run it, with us supporting",
    body: "You run your business. We stay on as your operating partner, improving what we built and handling your advertising, social media and staffing each month.",
    photo: "owner-in-control",
  },
];

// Recordings first, then the stills, so each row of two holds the same shape.
const SHOWN = [...PLATFORMS].sort((a, b) => Number(hasVideo(b.slug)) - Number(hasVideo(a.slug)));

// Eight sections (Stage 69). At most one call to action each, alternating
// between the free assessment and a call: form, call, assessment, call, assessment, call.
export default function HomePage() {
  return (
    <div className="flex flex-col">
      <HomeHero secondary={{ href: "#what-we-do", label: "See what we do" }} video={heroVideoFiles()} />

      {/* 2. WHICH ONE OF THESE */}
      <Band id="how-we-help" tone="raised">
        <BandHeading title="Which one of these is your company?" lead="If you recognise yourself in one of these, we have already built the fix for somebody else." />
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {HOW_WE_HELP.map((c) => (
            <div key={c.title} className="overflow-hidden rounded-[20px] border border-[var(--hairline)] bg-[var(--ground)]">
              <Photo name={c.photo} sizes="(min-width: 768px) 620px, 100vw" className="aspect-[16/8] rounded-none" />
              <div className="flex flex-col gap-3 p-7 sm:p-8">
                <h3 className="text-[26px] leading-tight text-[var(--accent)] sm:text-[30px]">&ldquo;{c.title}&rdquo;</h3>
                <p className="text-[17px] leading-relaxed text-[var(--muted-dark)]">{c.body}</p>
              </div>
            </div>
          ))}
        </div>
      </Band>

      {/* 3. WE BUILD IT. WE FIX IT. YOU RUN IT. */}
      <Band tone="light" id="how-it-works">
        <BandHeading title={THE_LINE} />
        <div className="mkt-accent grid grid-cols-1 overflow-hidden rounded-[20px] lg:grid-cols-[1.25fr_1fr]">
          <div className="flex flex-col justify-center gap-5 p-7 sm:p-10">
            <h3 className="text-[19px] leading-tight !tracking-[-0.01em] sm:text-[21px]">What an operating partner is</h3>
            <p className="text-pretty text-[23px] font-bold leading-[1.16] tracking-[-0.03em] sm:text-[30px]">{IDENTITY.whatItIs.join(" ")}</p>
          </div>
          <Photo name="owner-leaving" className="aspect-[16/10] rounded-none lg:aspect-auto lg:h-full" />
        </div>
        <p className="text-[17px] leading-relaxed text-[var(--muted)] sm:text-[19px]">Three steps, and you can stop after any of them.</p>
        <ol className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.title} className="flex flex-col gap-4">
              <Photo name={s.photo} sizes="(min-width: 768px) 400px, 100vw" className="aspect-[3/2]" />
              <h3 className="text-balance pt-1 text-[26px] leading-[1.08] sm:text-[30px]">
                <span className="sr-only">Step {i + 1}: </span>
                {s.title}
              </h3>
              <p className="max-w-[46ch] text-[17px] leading-relaxed text-[var(--muted)]">{s.body}</p>
            </li>
          ))}
        </ol>
        <div className="flex flex-col gap-4">
          <BookACall />
          <p className="text-[15px] text-[var(--muted)]">30 minutes. If it&apos;s not a fit, we&apos;ll tell you on the call.</p>
        </div>
      </Band>

      {/* 4. SEE IT RUNNING: every platform once */}
      <section id="see-it-running">
        <div className="page-container pb-10 pt-16 sm:pt-24">
          <BandHeading
            title="See it running"
            lead="Six platforms we built, live right now. These are the real screens, in businesses that depend on them to dispatch work, pay people and get paid."
          />
        </div>
        <Marquee items={PLATFORMS.map((p) => p.name)} />
        <div className="page-container flex flex-col gap-12 pb-16 pt-12 sm:pb-24">
          <ul className="grid grid-cols-1 gap-x-8 gap-y-12 md:grid-cols-2">
            {SHOWN.map((p) => (
              <li key={p.slug} id={p.slug} className="flex flex-col gap-4">
                <PlatformShot platform={p} />
                <p className="text-[17px] leading-relaxed text-[var(--muted)]">{CASE_STUDIES.find((c) => c.slug === p.slug)!.lead}</p>
                <CaseStudyLink platform={p} />
              </li>
            ))}
          </ul>
          <LinkButton href={FREE_SCAN_HREF} variant="primary" className="btn-lg self-start">
            {FREE_ASSESSMENT_LABEL}
          </LinkButton>
        </div>
      </section>

      {/* 5. ONE JOB, START TO FINISH */}
      <div className="border-t border-[var(--hairline)]">
        <Band className="sm:py-20">
          <BandHeading title="One job, start to finish." />
          <SystemInMotion scenario="home" />
        </Band>
      </div>

      {/* 6. SIX LINES OF WORK, with the short version of the /ai section */}
      <Band id="what-we-do" tone="light">
        <BandHeading title="Six lines of work, run as one." lead="Any industry. Nationwide, delivered remotely." />
        <SixLineCards />
        <div id="ai-jobs" className="grid grid-cols-1 gap-8 pt-6 lg:grid-cols-2 lg:gap-16">
          <Photo name="after-hours-call" className="lg:aspect-auto lg:h-full lg:min-h-[420px]" />
          <div className="flex flex-col gap-6">
            <h3 className="text-[30px] leading-[1.05] sm:text-[42px]">What AI can take off your plate</h3>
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
          </div>
        </div>
        <BookACall />
      </Band>

      {/* 7. FREE ASSESSMENT */}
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

      {/* 8. CLOSING CALL TO ACTION */}
      <CtaBand heading="Stop running the company from your phone." line="Tell us what you want built. 30-minute call. We'll tell you what we'd build first and what it would take." />
    </div>
  );
}
