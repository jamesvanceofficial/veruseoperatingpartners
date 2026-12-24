import { connection } from "next/server";
import { BrandMark } from "@/shared/ui/BrandMark";
import { createAdminClient } from "@/shared/supabase/admin";
import { getQuestionsForType } from "@/modules/assessments/data";
import { QuickScanWizard } from "@/modules/assessments/QuickScanWizard";
import { SiteTracker } from "@/modules/tracking/SiteTracker";
import { FadeUp } from "@/modules/marketing/animation/FadeUp";
import { StatBand } from "@/modules/marketing/StatBand";
import { CompassMark } from "@/shared/ui/CompassMark";
import { OrganizationJsonLd, pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Free Business Assessment: Find Your Bottleneck | VERUS",
  description: "Free Business Assessment: twenty questions, about four minutes. Get a score out of 100 and the three bottlenecks holding your company back. No call required.",
  path: "/scan",
});

// Public, unauthenticated — reads go through the admin client since RLS
// on assessment_questions/categories is scoped `to authenticated` only.
export default async function ScanPage() {
  // Stage 53 — read the questions per request, not baked in at build time, so a new question set never needs a rebuild to show up.
  await connection();
  const admin = createAdminClient();
  const questions = await getQuestionsForType(admin, "quick_scan");

  return (
    <div className="mkt flex min-h-screen flex-col">
      <OrganizationJsonLd />
      <SiteTracker />
      <header className="relative z-10 flex items-center justify-between px-8 py-6">
        <BrandMark size="md" nameOnly />
        <a href="/login" className="text-[12.5px] font-medium text-[var(--muted)] transition-colors hover:text-[var(--accent-text)]">
          Client / Team Login
        </a>
      </header>

      {/* Stage 53 — the office at night, behind every screen of the free assessment (start, questions, result). Fixed, so a long result page never stretches it. */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <picture>
          <source media="(max-width: 767px)" srcSet="/images/backgrounds/office-night-1280.webp" />
          <img
            src="/images/backgrounds/office-night-2560.webp"
            alt="A dark executive office at night overlooking the city"
            width={2560}
            height={1440}
            fetchPriority="high"
            className="h-full w-full object-cover object-[48%_50%]"
          />
        </picture>
        <div className="absolute inset-0 bg-black/55" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(0,0,0,0.35),rgba(0,0,0,0.75))]" />
      </div>

      <section className="relative z-10 flex flex-1 flex-col justify-center">
        <div className="page-container flex flex-col gap-10 py-10">
          <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-4 text-center">
            <FadeUp>
              <span className="flex items-center gap-2.5">
                <CompassMark className="h-6 w-6" />
                <span className="section-eyebrow">Free Business Assessment</span>
              </span>
            </FadeUp>
            <FadeUp delayMs={60}>
              <h1 className="text-[26px] font-semibold leading-tight text-[var(--text)] sm:text-[32px]">
                Where does your business actually stand?
              </h1>
            </FadeUp>
            <FadeUp delayMs={120}>
              <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
                20 questions, four minutes, one honest score. Pick the answer that&apos;s true today — nothing in between.
              </p>
            </FadeUp>
          </div>

          <FadeUp delayMs={180}>
            <div className="mx-auto w-full max-w-2xl">
              <StatBand
                stats={[
                  { value: 10, label: "Categories" },
                  { value: 20, label: "Questions" },
                  { value: 4, label: "Minutes" },
                  { value: 100, label: "Point Scale" },
                ]}
              />
            </div>
          </FadeUp>

          <FadeUp delayMs={220}>
            <div className="mx-auto w-full max-w-xl">
              <QuickScanWizard questions={questions} />
            </div>
          </FadeUp>
        </div>
      </section>
    </div>
  );
}
