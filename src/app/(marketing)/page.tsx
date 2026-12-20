import { LinkButton } from "@/shared/ui/LinkButton";
import { CompassRose } from "@/shared/ui/CompassRose";
import { BOOK_A_CALL_HREF, FREE_SCAN_HREF } from "@/modules/marketing/links";
import { Band, BandHeading, LinkList, MethodSteps, SixLineCards } from "@/modules/marketing/blocks";
import { PlatformShot } from "@/modules/marketing/home/PlatformShot";
import { Marquee } from "@/modules/marketing/home/Marquee";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { IDENTITY } from "@/modules/marketing/positioning";
import { pageMetadata } from "@/modules/marketing/seo";
import { AI_USE_CASE_PAGES } from "@/modules/marketing/servicePages";

export const metadata = pageMetadata({
  title: "Operating Partner for Owner-Run Companies | VERUS",
  description:
    "VERUS is the operating partner for owner-run companies. We build the AI, systems and processes you run on, then run your ads, social and staffing.",
  path: "/",
});

const HOW_WE_HELP = [
  {
    title: "Everything goes through me.",
    body: "Every quote, every schedule change, every exception waits on the owner. We move those decisions into a system with rules, so the business runs when you're not in it.",
  },
  {
    title: "I don't trust my own numbers.",
    body: "Jobs, payroll and billing live in different places, so nothing reconciles. We put them on one record, so cost, profit and what's owed stop being opinions.",
  },
  {
    title: "We grew and it broke.",
    body: "What worked at ten people collapses at forty. We rebuild the operating layer underneath so headcount stops being the thing that breaks you.",
  },
  {
    title: "My people are doing robot work.",
    body: "Typing, re-typing, copying between tools, chasing paper. We automate the repeatable parts and document the rest so a new hire is useful in a week.",
  },
];

const NEXT_STEPS = [
  { n: 1, title: "Book a 30-minute call", body: "You describe what's breaking. We tell you what we'd build first and roughly what it costs. No deck, no pitch." },
  {
    n: 2,
    title: "We scope the first build",
    body: "A written proposal for the one bottleneck worth fixing now — what gets built, how long, what it costs, what changes for you.",
  },
  {
    n: 3,
    title: "We build it and run it",
    body: "Work starts within days, not quarters. When it's live, it moves onto a monthly plan that keeps it maintained and growing.",
  },
];

export default function HomePage() {
  return (
    <div className="flex flex-col">
      {/* HERO: the one line, then one example piece of work moving through a system */}
      <section className="relative overflow-hidden">
        <div className="pointer-events-none absolute -right-[28vw] top-[42%] w-[min(1100px,120vw)] -translate-y-1/2 sm:-right-[14vw] lg:-right-[6vw] lg:w-[min(1000px,72vw)]" aria-hidden="true">
          <CompassRose className="compass-spin-slow h-auto w-full" opacity={0.14} />
        </div>
        <div className="page-container relative flex flex-col gap-7 pb-12 pt-14 sm:pb-16 sm:pt-20 lg:pt-24">
          <h1 className="max-w-[17ch] text-balance text-[clamp(42px,8vw,100px)] leading-[0.95] text-[var(--white)]">
            The operating partner owner&#8209;run companies never get.
          </h1>
          <p className="max-w-[60ch] text-[17px] leading-relaxed text-[var(--muted-dark)] sm:text-[20px]">{IDENTITY.oneLine}</p>
          <div className="flex flex-wrap gap-3">
            <LinkButton href={BOOK_A_CALL_HREF} variant="primary">
              Book a call
            </LinkButton>
            <LinkButton href="#what-we-do" variant="secondary">
              See what we do
            </LinkButton>
          </div>
        </div>
        <div className="page-container relative pb-16 sm:pb-24">
          <SystemInMotion scenario="home" />
        </div>
      </section>

      {/* WHAT AN OPERATING PARTNER IS: three short lines */}
      <section className="mkt-accent" aria-labelledby="operating-partner">
        <div className="page-container flex flex-col gap-8 py-16 sm:py-24">
          <h2 id="operating-partner" className="text-[19px] leading-tight !tracking-[-0.01em] sm:text-[22px]">
            What an operating partner is
          </h2>
          <div className="flex flex-col gap-6 text-[28px] font-bold leading-[1.08] tracking-[-0.04em] sm:gap-8 sm:text-[48px]">
            {IDENTITY.whatItIs.map((line) => (
              <p key={line} className="max-w-[30ch] text-pretty">
                {line}
              </p>
            ))}
          </div>
        </div>
      </section>

      {/* THE SIX LINES */}
      <Band id="what-we-do">
        <BandHeading title="Six lines of work, run as one." lead="Any industry. Nationwide, delivered remotely." />
        <SixLineCards />
      </Band>

      {/* WHAT AI CAN TAKE OFF YOUR PLATE: the short version of the /ai section */}
      <Band tone="raised" id="ai-jobs">
        <BandHeading title="What AI can take off your plate" />
        <LinkList items={[...AI_USE_CASE_PAGES.map((p) => ({ href: p.path, title: p.name })), { href: "/ai", title: "All the AI we build" }]} />
      </Band>

      {/* FIND IT / BUILD IT / RUN IT */}
      <Band tone="light" id="how-it-works">
        <BandHeading title="We find it, build it and run it." />
        <MethodSteps />
      </Band>

      {/* WHAT WE'VE BUILT */}
      <section id="built" className="flex flex-col">
        <div className="page-container flex flex-col gap-4 pb-10 pt-20 sm:pt-28">
          <h2 className="max-w-[18ch] text-[36px] leading-[1.02] sm:text-[60px]">Six platforms we built, live right now.</h2>
          <p className="max-w-[62ch] text-[17px] leading-relaxed text-[var(--muted-dark)] sm:text-[19px]">
            Not pilots. Not slide decks. These are the real screens, in businesses that depend on them to dispatch work, pay people and get paid.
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
            <div className="grid grid-cols-1 gap-8 md:grid-cols-3">
              {[
                ["Why", p.why],
                ["What we built", p.built],
                ["What it does", p.does],
              ].map(([heading, body]) => (
                <div key={heading} className="flex flex-col gap-2.5">
                  <h4 className="text-[18px] leading-tight">{heading}</h4>
                  <p className="text-[16px] leading-relaxed text-[var(--muted)]">{body}</p>
                </div>
              ))}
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
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {HOW_WE_HELP.map((c) => (
              <div key={c.title} className="flex flex-col gap-4 rounded-[20px] border border-[var(--hairline)] bg-[var(--raised)] p-7 sm:p-9">
                <h3 className="text-[26px] leading-tight text-[var(--accent)] sm:text-[30px]">&ldquo;{c.title}&rdquo;</h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted-dark)]">{c.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* WHAT HAPPENS NEXT — light */}
      <section id="next-steps" className="mkt-light">
        <div className="page-container flex flex-col gap-12 py-20 sm:py-28">
          <div className="flex flex-col gap-4">
            <h2 className="text-[36px] leading-[1.02] sm:text-[60px]">What happens next.</h2>
            <p className="text-[17px] leading-relaxed text-[var(--muted)] sm:text-[19px]">Three steps, and you can stop after any of them.</p>
          </div>
          <ol className="grid grid-cols-1 gap-10 md:grid-cols-3 md:gap-8">
            {NEXT_STEPS.map((s) => (
              <li key={s.n} className="flex flex-col gap-4">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent)] text-[18px] font-bold text-[#08090b]" aria-hidden="true">
                  {s.n}
                </span>
                <h3 className="text-[24px] leading-tight">
                  <span className="sr-only">Step {s.n}: </span>
                  {s.title}
                </h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted)]">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-3">
              <LinkButton href={BOOK_A_CALL_HREF} variant="primary">
                Book a call
              </LinkButton>
              <LinkButton href={FREE_SCAN_HREF} variant="secondary">
                Not ready? Take the free scan
              </LinkButton>
            </div>
            <p className="text-[15px] text-[var(--muted)]">30 minutes. If it&apos;s not a fit, we&apos;ll tell you on the call.</p>
          </div>
        </div>
      </section>

      {/* FREE SCAN — dark */}
      <section id="free-scan">
        <div className="page-container grid grid-cols-1 items-center gap-12 py-20 sm:py-28 lg:grid-cols-2">
          <div className="flex flex-col gap-5">
            <h2 className="text-[36px] leading-[1.02] sm:text-[52px]">Not ready to talk? Find out where you stand.</h2>
            <p className="max-w-[54ch] text-[17px] leading-relaxed text-[var(--muted-dark)]">
              Twenty questions across ten parts of the company, about four minutes. You get a score, where you sit on the scale, and your top three bottlenecks. Nothing to pay, no call required.
            </p>
            <div>
              <LinkButton href={FREE_SCAN_HREF} variant="primary">
                Take the free scan
              </LinkButton>
            </div>
          </div>
          <div className="h-[360px] overflow-hidden rounded-[20px] border border-[var(--hairline-strong)] bg-[var(--raised)] sm:h-[460px]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/product/report-screenshot.webp"
              alt="An example VERUS report showing an overall score, the scale and a ranked bottleneck list"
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
