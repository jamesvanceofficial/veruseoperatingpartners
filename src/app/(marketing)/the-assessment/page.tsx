import { LinkButton } from "@/shared/ui/LinkButton";
import { Card } from "@/shared/ui/Card";
import { Badge } from "@/shared/ui/Badge";
import { SectionHeading } from "@/modules/marketing/SectionHeading";
import { TwoColSection } from "@/modules/marketing/TwoColSection";
import { FadeUp } from "@/modules/marketing/animation/FadeUp";
import { AnimatedScoreGauge } from "@/modules/marketing/animation/AnimatedScoreGauge";
import { ScreenshotStage } from "@/modules/marketing/ScreenshotStage";
import { CompassDivider } from "@/modules/marketing/CompassDivider";
import { CategoryWeightChart } from "@/modules/marketing/CategoryWeightChart";
import { BandScale } from "@/modules/assessments/BandScale";
import { RankedBottleneckList } from "@/modules/assessments/RankedBottleneckList";
import { SAMPLE_SCORE, SAMPLE_BANDS, SAMPLE_BOTTLENECKS, SAMPLE_QUESTION } from "@/modules/marketing/sampleAssessment";
import { BookACall, FaqBand, PageHero, Split } from "@/modules/marketing/blocks";
import { pageMetadata } from "@/modules/marketing/seo";
import { createAdminClient } from "@/shared/supabase/admin";
import { getCategories } from "@/modules/assessments/data";

export const metadata = pageMetadata({
  title: "The Full Business Assessment: Find What to Fix First | VERUS",
  description: "The full Business Assessment: how VERUS finds what to fix before building anything. 120 questions across ten parts of the company, scored and ranked by what costs you most.",
  path: "/the-assessment",
});

const OBJECTIONS = [
  {
    question: "Why not just hire a consultant?",
    answer:
      "A consultant hands you a plan to execute yourself. VERUS diagnoses the same way, then builds the fix and stays on as your operating partner while you run the business.",
  },
  {
    question: "I already have software.",
    answer:
      "The full Business Assessment accounts for what you already have. Sometimes the right build connects and fixes what exists rather than replacing it.",
  },
  {
    question: "I don't have time for this.",
    answer:
      "It's 120 questions you answer at your own pace through a private link. Most owners finish it in one sitting, with no meeting to schedule.",
  },
  {
    question: "How do I know it's worth doing?",
    answer:
      "You get your score, your band and every bottleneck ranked by what it's costing you, whether or not you ever build anything with us.",
  },
] as const;

export default async function TheAssessmentPage() {
  // assessment_categories is RLS-scoped `to authenticated` only (real
  // content, not sensitive) — same reasoning as /scan, so this read goes
  // through the admin client rather than the request-scoped one.
  const admin = createAdminClient();
  let categories: Awaited<ReturnType<typeof getCategories>> = [];
  try {
    categories = await getCategories(admin);
  } catch {
    // Degrade gracefully if migrations haven't run — the page still explains the assessment, just without the live category list.
  }

  return (
    <div className="flex flex-col">
      <PageHero
        title="Find the Bottleneck Before Fixing Anything."
        lead="The full Business Assessment is how we find what to fix before anything is built. It scores the business out of 100 and ranks your bottlenecks by what they're costing you."
        secondary={{ href: "/scan", label: "Start with the free assessment" }}
        visual={
          <ScreenshotStage
            maxWidthClassName="max-w-xl"
            src="/images/product/runner-screenshot.webp"
            alt="The VERUS assessment runner mid-question, showing answer choices and a live provisional score"
          />
        }
      />

      {categories.length > 0 ? (
        <section className="relative overflow-hidden border-y border-[var(--hairline)] bg-[var(--surface)]">
          <CompassDivider side="left" opacity={0.3} />
          <div className="page-container relative py-11 sm:py-14">
            <TwoColSection
              reverse
              visual={
                <FadeUp>
                  <Card strong className="glass-panel-elevated">
                    <CategoryWeightChart categories={categories.map((c) => ({ id: c.id, name: c.name, weight: c.weight }))} />
                  </Card>
                </FadeUp>
              }
            >
              <FadeUp>
                <SectionHeading
                  eyebrow="What It Covers"
                  title="Every Part of the Business, Weighted By What Actually Matters"
                  description="Operations carries four times the weight of Vision, because that's where owner-run companies are usually bottlenecked."
                />
              </FadeUp>
            </TwoColSection>
          </div>
        </section>
      ) : null}

      {/* HOW SCORING WORKS — a real sample question, visual left */}
      <section className="page-container py-11 sm:py-14">
        <TwoColSection
          visual={
            <FadeUp>
              <Card strong className="flex flex-col gap-4">
                <span className="self-start">
                  <Badge tone="gold">{SAMPLE_QUESTION.category}</Badge>
                </span>
                <p className="text-[14px] font-medium leading-relaxed text-[var(--cream)]">{SAMPLE_QUESTION.text}</p>
                <div className="flex flex-col gap-2">
                  {SAMPLE_QUESTION.options.map((opt) => (
                    <div
                      key={opt.value}
                      className="flex items-center gap-3 rounded-[var(--radius-sm)] border border-[var(--hairline-strong)] bg-[var(--navy)] px-3.5 py-2.5"
                    >
                      <span className="font-tabular text-[12px] font-semibold text-[var(--gold-light)]">{opt.value}</span>
                      <span className="text-[12.5px] text-[var(--cream)]">{opt.label}</span>
                    </div>
                  ))}
                </div>
              </Card>
            </FadeUp>
          }
        >
          <FadeUp>
            <SectionHeading eyebrow="The Format" title="Every Question Uses the Same 0-3 Ladder" />
          </FadeUp>
          <FadeUp delayMs={80}>
            <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
              0 is nothing in place. 1 is ad hoc. 2 is documented. 3 is documented{" "}
              <span className="font-semibold text-[var(--cream)]">and</span> running well. No gut feeling, just where a real answer lands.
            </p>
          </FadeUp>
          <FadeUp delayMs={160}>
            <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
              120 questions, 12 per category, every one scored the same way — so the result is a real measurement, not an opinion.
            </p>
          </FadeUp>
          <FadeUp delayMs={200}>
            <BookACall />
          </FadeUp>
        </TwoColSection>
      </section>

      {/* THE RESULT — ranked bottleneck list visual, text right */}
      <section className="border-t border-[var(--hairline)] bg-[var(--surface)]">
        <div className="page-container py-11 sm:py-14">
          <TwoColSection
            reverse
            visual={
              <FadeUp>
                <RankedBottleneckList items={SAMPLE_BOTTLENECKS} title="Sample Ranked Bottlenecks" />
              </FadeUp>
            }
          >
            <FadeUp>
              <SectionHeading eyebrow="The Result" title="A Score, a Band, and a Ranked List of What to Fix First" />
            </FadeUp>
            <FadeUp delayMs={80}>
              <div className="flex items-center gap-4">
                <AnimatedScoreGauge score={SAMPLE_SCORE} className="w-16 shrink-0" />
                <div>
                  <h3 className="text-[14px] font-semibold text-[var(--cream)]">An Enterprise Score</h3>
                  <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
                    A single number out of 100 that reflects where the business actually stands today.
                  </p>
                </div>
              </div>
            </FadeUp>
            <FadeUp delayMs={140}>
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--cream)]">A Band</h3>
                <div className="mt-2">
                  <BandScale score={SAMPLE_SCORE} bands={SAMPLE_BANDS} />
                </div>
              </div>
            </FadeUp>
            <FadeUp delayMs={200}>
              <div>
                <h3 className="text-[14px] font-semibold text-[var(--cream)]">A Ranked Bottleneck List</h3>
                <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
                  Your biggest constraints, ranked by weighted impact — so the build addresses what&apos;s actually costing you the
                  most, first.
                </p>
              </div>
            </FadeUp>
          </TwoColSection>
        </div>
      </section>

      {/* OBJECTIONS — honest, brief answers to what actually stops an owner from booking */}
      <FaqBand items={OBJECTIONS} photo="partner-meeting" title="What owners ask before booking" />

      <Split photo="office-night" title="Not ready for the full Business Assessment? Start with the free assessment." lead="A shorter, no-cost version that still gives you a real score in minutes." flip>
        <LinkButton href="/scan" variant="primary" className="btn-lg self-start">
          Get your free assessment
        </LinkButton>
      </Split>
    </div>
  );
}
