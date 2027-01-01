import { CurrentYear } from "@/modules/marketing/CurrentYear";
import { BrandMark } from "@/shared/ui/BrandMark";
import { Band, BandHeading, CheckList, FaqBand, MethodSteps, OperatingPartnerBand, HomeHero, PlatformBand, SixLinesBand, Split } from "@/modules/marketing/blocks";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { FREE_ASSESSMENT_LABEL, FREE_SCAN_HREF } from "@/modules/marketing/links";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { IDENTITY } from "@/modules/marketing/positioning";
import { OrganizationJsonLd, pageMetadata } from "@/modules/marketing/seo";
import { CtaBand, MidCta } from "@/modules/marketing/home/CtaBand";
import { PlatformShot } from "@/modules/marketing/home/PlatformShot";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { ChatWidget } from "@/modules/assistant/ui/ChatWidget";
import { LegalLinks } from "@/modules/marketing/MarketingFooter";
import { MobileCallBar } from "@/modules/marketing/MobileCallBar";
import { SiteTracker } from "@/modules/tracking/SiteTracker";
import { LinkButton } from "@/shared/ui/LinkButton";

// Stage 37 — the dedicated paid-traffic landing page. No site navigation
// anywhere on this page (see the deliberately nav-free header/footer
// below) — the only two exits are /book and /scan. Excluded from the
// sitemap and marked noindex: this page exists to receive ad clicks, not
// to be found organically.
// Stage 42 — speaks as the operating partner. Stage 52 — the hero form
// goes straight into the free assessment, details carried over.
export const metadata = pageMetadata({
  title: "Your Company Should Run on Systems, Not on You | VERUS",
  description: "VERUS is the operating partner for owner-run companies. We build it. We fix it. You run it. Get your free assessment today.",
  path: "/start",
  noindex: true,
});

const SCAN = { href: FREE_SCAN_HREF, label: FREE_ASSESSMENT_LABEL };

const RECOGNITION = [
  { title: "Your phone never stops", body: "Every question a system could answer gets texted to you." },
  { title: "You can't take a day off", body: "Nothing moves without you, so a day off means a pile waiting when you get back." },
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
    answer: "No. We don't coach or mentor, and we don't hand you a plan to carry out yourself. We build the fix alongside your people and stay on as your operating partner. You run the business.",
  },
  {
    question: "What happens on the call?",
    answer: "About 30 minutes. You describe what's breaking, and we tell you what we'd build first. If it isn't a fit, we say so.",
  },
  {
    question: "What if I'm not ready to talk?",
    answer: "Take the free assessment. It takes about four minutes and you see your result whether or not you ever talk to us.",
  },
];

export default function StartPage() {
  const w2d = PLATFORMS.find((p) => p.slug === "w2d-leadflow")!;
  return (
    <div className="mkt flex min-h-screen flex-col">
      <OrganizationJsonLd />
      <SiteTracker />
      {/* Deliberately not a <Link> — this page has zero site navigation, only the /book and /scan buttons count as exits. */}
      <div className="page-container py-6">
        <BrandMark size="md" nameOnly />
      </div>

      <main className="flex-1">
        <HomeHero secondary={SCAN} note="Get your free assessment today, so your business can get started working for you." />

        <PlatformBand linked={false} platform={w2d} title="See what we build." note="W2D LeadFlow runs from the first lead to the final invoice." />

        <Band>
          <BandHeading title="One job, start to finish." />
          <SystemInMotion scenario="home" />
        </Band>

        <Split tone="light" photo="owner-night" title="When everything runs through you." items={RECOGNITION} cta />

        <OperatingPartnerBand />

        <Band>
          <BandHeading title="How it works" />
          <MethodSteps />
        </Band>

        <SixLinesBand linked={false} photo="six-lines-hub" />

        <MidCta />

        <Band>
          <BandHeading title="Two companies we did this for." />
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
            {CASE_STUDIES.filter((cs) => cs.slug === "rbl-safety" || cs.slug === "radiant-moments").map((cs) => (
              <div key={cs.slug} className="flex flex-col gap-4">
                <PlatformShot platform={PLATFORMS.find((p) => p.slug === cs.slug)!} />
                <h3 className="text-[26px] leading-tight">{cs.client}</h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted)]">{cs.summary}</p>
              </div>
            ))}
          </div>
        </Band>

        <Split tone="raised" photo="follow-the-steps" title="Not ready to talk? Start with the free assessment." flip>
          <CheckList items={SCAN_FACTS} />
          <LinkButton href={SCAN.href} variant="secondary" className="btn-lg self-start">
            {SCAN.label}
          </LinkButton>
        </Split>

        <FaqBand items={START_FAQ} photo="office-night" />

        <CtaBand heading="Find out what's holding the company back." line="One call with an operating partner. About 30 minutes." />
      </main>

      {/* Deliberately no site navigation: only the two legal pages (Stage 67). */}
      <footer className="page-container flex flex-wrap items-center gap-x-6 gap-y-1 py-8 text-[14px] text-[var(--muted)]">
        <p>
          &copy; <CurrentYear /> {IDENTITY.name}. {IDENTITY.delivery}
        </p>
        <LegalLinks />
      </footer>
      <MobileCallBar />
      <ChatWidget />
    </div>
  );
}
