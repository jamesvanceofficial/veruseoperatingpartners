import { BrandMark } from "@/shared/ui/BrandMark";
import { Band, BandHeading, CheckList, Columns, FaqBand, MethodSteps, PageHero, SixLinesBand } from "@/modules/marketing/blocks";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { FREE_SCAN_HREF } from "@/modules/marketing/links";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { IDENTITY } from "@/modules/marketing/positioning";
import { OrganizationJsonLd, pageMetadata } from "@/modules/marketing/seo";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { LinkButton } from "@/shared/ui/LinkButton";

// Stage 37 — the dedicated paid-traffic landing page. No site navigation
// anywhere on this page (see the deliberately nav-free header/footer
// below) — the only two exits are /contact and /scan. Excluded from the
// sitemap and marked noindex: this page exists to receive ad clicks, not
// to be found organically.
// Stage 42 — speaks as the operating partner; the call leads, the scan is
// the second option.
export const metadata = pageMetadata({
  title: "Could Your Company Run 30 Days Without You? | VERUS",
  description: "VERUS is the operating partner for owner-run companies. We find what holds the company back, build the fix, and stay to run it.",
  path: "/start",
  noindex: true,
});

const SCAN = { href: FREE_SCAN_HREF, label: "Take the free scan" };

const RECOGNITION = [
  { title: "Your phone never stops", body: "Every question a system could answer gets texted to you: the crew, the schedule, the customer waiting on a reply." },
  { title: "You can't take a day off", body: "Your people are good. But nothing moves without you, so a day off means a pile waiting when you get back." },
  { title: "You know where the problem is", body: "You haven't had the time, or the help, to fix it. So you work around it again." },
  { title: "Every hire adds questions", body: "More people without systems and processes means more decisions coming to you." },
];

const SCAN_FACTS = [
  "Twenty questions, about four minutes",
  "A score out of 100 and your top three bottlenecks, on screen right away",
  "Free, with no card and no call required",
];

const START_FAQ = [
  {
    question: "What is an operating partner?",
    answer: IDENTITY.whatItIs.join(" "),
  },
  {
    question: "Do you work with my industry?",
    answer: "Yes. We work in any industry, nationwide and remotely. How we find the problem stays the same. What we build depends on your company.",
  },
  {
    question: "Is this coaching or consulting?",
    answer: "No. We don't coach or mentor, and we don't hand you a plan to carry out yourself. We build the fix alongside your people and stay on to run it.",
  },
  {
    question: "What happens on the call?",
    answer: "About 30 minutes. You describe what's breaking, and we tell you what we'd build first. If it isn't a fit, we say so.",
  },
  {
    question: "What if I'm not ready to talk?",
    answer: "Take the free scan. It takes about four minutes and you see your result whether or not you ever talk to us.",
  },
];

export default function StartPage() {
  return (
    <div className="mkt flex min-h-screen flex-col">
      <OrganizationJsonLd />
      {/* Deliberately not a <Link> — this page has zero site navigation, only the /contact and /scan buttons count as exits. */}
      <div className="page-container py-6">
        <BrandMark size="md" />
      </div>

      <main className="flex-1">
        <PageHero
          title="Could your company run for 30 days without you?"
          lead={`If the answer is no, the company needs an operating partner. ${IDENTITY.oneLine}`}
          secondary={SCAN}
          visual={<SystemInMotion scenario="home" />}
        />

        <Band tone="light">
          <BandHeading title="When everything runs through you." />
          <Columns items={RECOGNITION} cols={4} />
        </Band>

        <Band tone="accent">
          <BandHeading title="What an operating partner is" />
          <div className="flex flex-col gap-4 text-[20px] leading-relaxed sm:text-[26px] sm:leading-snug">
            {IDENTITY.whatItIs.map((line) => (
              <p key={line} className="max-w-[46ch]">
                {line}
              </p>
            ))}
          </div>
        </Band>

        <Band>
          <BandHeading title="How it works" />
          <MethodSteps />
        </Band>

        <SixLinesBand linked={false} />

        <Band>
          <BandHeading title="Two companies we did this for." />
          <Columns items={CASE_STUDIES.map((cs) => ({ title: cs.client, body: cs.summary }))} cols={2} />
        </Band>

        <Band tone="raised" className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-16">
          <BandHeading title="Not ready to talk? Start with the free scan." />
          <div className="flex flex-col gap-7">
            <CheckList items={SCAN_FACTS} />
            <LinkButton href={SCAN.href} variant="secondary" className="self-start">
              {SCAN.label}
            </LinkButton>
          </div>
        </Band>

        <FaqBand items={START_FAQ} />

        <CtaBand heading="Find out what's holding the company back." line="One call with an operating partner. About 30 minutes." />
      </main>

      {/* Deliberately no footer nav — plain, non-linked close. */}
      <footer className="page-container py-8 text-[14px] text-[var(--muted)]">
        &copy; {new Date().getFullYear()} {IDENTITY.name}. {IDENTITY.delivery}
      </footer>
    </div>
  );
}
