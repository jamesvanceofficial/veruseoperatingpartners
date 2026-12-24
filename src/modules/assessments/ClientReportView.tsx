import { Card } from "@/shared/ui/Card";
import { Badge } from "@/shared/ui/Badge";
import { BrandMark } from "@/shared/ui/BrandMark";
import { CompassRose } from "@/shared/ui/CompassRose";
import { cn } from "@/shared/ui/cn";
import { formatCurrency, formatLongDate } from "@/shared/format";
import { categoryScoreTone } from "./scoreTone";
import { CATEGORY_BOTTLENECK_COPY } from "./bottleneckCopy";
import { WEIGHTING_RATIONALE, CATEGORY_SCORE_MEANING, CATEGORY_TYPICAL_COST, CATEGORY_FIX_INVOLVES, NEXT_STEPS, VERUS_CONTACT } from "./reportCopy";
import {
  BUILD_TIER_INFO,
  SUPPORT_TIER_INFO,
  SUPPORT_SUBSCRIPTION_NAME,
  STABILIZATION_PERIOD_DAYS,
  computeFirstBillingDate,
  type SupportTier,
} from "./buildTiers";
import { BusinessProfilePanels } from "./BusinessProfilePanels";
import { hasBusinessProfile } from "./profileData";
import { computeScopeOfWork } from "./scopeOfWork";
import { getEffectiveBuildScope } from "./effectiveScope";
import { getSupportTierValueJustification, MANAGED_IT_PER_USER_RANGE } from "./supportTierValue";
import { FLAT_FEE_ADD_ONS, VA_ASSIGNMENT_FEE_LABEL, VA_ASSIGNMENT_FEE_DESCRIPTION, VA_MINIMUM_HOURS_PER_WEEK, VA_ROLES, VA_TERMS } from "./supportAddOns";
import { redactPriceMentions, PRICING_HIDDEN_MESSAGE, PRICING_HIDDEN_INLINE } from "./pricingGate";
import { BandScale } from "./BandScale";
import { CategoryBars, TONE_CLASS } from "./CategoryBars";
import type { AssessmentReport, Band } from "./types";

const SUPPORT_LADDER: Exclude<SupportTier, "custom">[] = ["base", "growth", "pro", "enterprise"];

function SectionHeading({ eyebrow, title }: { eyebrow: string; title: string }) {
  return (
    <div className="cr-avoid-break flex flex-col gap-1">
      <span className="section-label cr-tone-accent">{eyebrow}</span>
      <h2 className="text-[22px] font-semibold text-[var(--text)]">{title}</h2>
      <div className="mt-1 h-px w-16 bg-[var(--mark)]" />
    </div>
  );
}

/** A whole card's worth of pricing content, replaced with one deliberate line — never a blank space — while pricing_released is off. */
function PricingGateCard({ label }: { label: string }) {
  return (
    <Card strong className="cr-avoid-break flex flex-col items-center gap-1 py-6 text-center">
      <p className="section-label">{label}</p>
      <p className="text-[14px] italic text-[var(--muted)]">{PRICING_HIDDEN_MESSAGE}</p>
    </Card>
  );
}

/**
 * The client-facing executive document — distinct from AssessmentReportView
 * (the internal admin screen). No overrides, no Save buttons, no delete —
 * purely presentational. Stays in the dark COMPASS theme on screen; the
 * .client-report wrapper (see globals.css) converts it to a light,
 * navy/gold-accented print document. Full Assessment, completed, only —
 * the caller (the report page) is responsible for that gate.
 */
export function ClientReportView({
  report,
  bands,
  preparedByName,
}: {
  report: AssessmentReport;
  bands: Band[];
  preparedByName: string;
}) {
  const {
    assessment,
    orgName,
    bandLabel,
    bandDescription,
    categoryScores,
    notApplicableCount,
    financialProfile,
    businessPresence,
    workforce,
    operationalNeeds,
    revenuePerEmployee,
    realHeadcount,
  } = report;

  const byWeight = [...categoryScores].sort((a, b) => b.weight - a.weight);
  const top3 = [...categoryScores].sort((a, b) => a.bottleneckRank - b.bottleneckRank).slice(0, 3);

  const effectiveBuildTier = assessment.build_tier_override ?? assessment.recommended_build_tier;
  const effectiveSupportTier = assessment.support_tier_override ?? assessment.recommended_support_tier;
  const buildInfo = effectiveBuildTier ? BUILD_TIER_INFO[effectiveBuildTier] : null;
  const supportInfo = effectiveSupportTier ? SUPPORT_TIER_INFO[effectiveSupportTier] : null;
  const firstYearValue = buildInfo?.price != null && supportInfo?.price != null ? buildInfo.price + supportInfo.price * 9 : null;
  // The actual scope for THIS client — the tier's list plus a portal
  // deliverable (if needed) and one named line per automation task asked
  // for, never a portal/automation exclusion baked into the tier itself.
  const effectiveScope = effectiveBuildTier ? getEffectiveBuildScope(effectiveBuildTier, operationalNeeds) : null;

  const rankedBottlenecks = [...categoryScores]
    .sort((a, b) => a.bottleneckRank - b.bottleneckRank)
    .map((c) => ({ categoryName: c.categoryName, rawScore: c.rawScore }));
  const scopePlan = computeScopeOfWork(effectiveBuildTier, rankedBottlenecks, operationalNeeds);

  const score = assessment.enterprise_score ?? 0;
  const preparedDate = assessment.completed_at ?? assessment.created_at;
  // Stage 22 — findings are always visible; every dollar figure stays
  // hidden behind a deliberate placeholder until staff releases pricing.
  const pricingReleased = assessment.pricing_released;
  const firstBillingDate = computeFirstBillingDate(report.buildPackageHandoverDate);

  return (
    <div className="client-report flex flex-col">
      <div className="cr-footer">
        <span>
          {orgName} · Confidential
        </span>
        <span className="cr-page-number" />
      </div>

      {/* 1. COVER */}
      <section className="cr-cover cr-avoid-break relative flex min-h-[700px] flex-col overflow-hidden text-center">
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden="true">
          <CompassRose className="h-[640px] w-[640px]" opacity={0.07} />
        </div>
        <p className="section-label relative pt-1">Confidential</p>
        <div className="relative flex flex-1 flex-col items-center justify-center gap-8">
          <BrandMark size="cover" />
          <div className="flex flex-col items-center gap-3">
            <h1 className="text-[38px] font-semibold leading-tight text-[var(--text)]">Business Assessment</h1>
            <p className="text-[22px] font-medium text-[var(--accent-text)] cr-tone-accent">{orgName}</p>
          </div>
          <div className="flex flex-col items-center gap-1 text-[14px] text-[var(--muted)]">
            <p>Date prepared: {formatLongDate(preparedDate)}</p>
            <p>Prepared by: {preparedByName}</p>
          </div>
        </div>
      </section>

      {/* 2. EXECUTIVE SUMMARY */}
      <section className="cr-page-break flex flex-col gap-5 py-10">
        <SectionHeading eyebrow="Executive Summary" title="Where things stand" />
        <Card strong className="cr-avoid-break flex flex-col gap-2">
          <p className="text-[14px] leading-relaxed text-[var(--text)]">
            {orgName} scored <span className="font-semibold cr-tone-accent">{score} out of 100</span> — the{" "}
            <span className="font-semibold cr-tone-accent">{bandLabel ?? "—"}</span> band.{" "}
            {bandDescription}
          </p>
        </Card>

        <div className="flex flex-col gap-2">
          <p className="section-label">The three things holding it back</p>
          <ul className="flex flex-col gap-2">
            {top3.map((c, i) => (
              <li key={c.categoryId} className="cr-avoid-break flex items-start gap-2.5 text-[14px] leading-relaxed text-[var(--text)]">
                <span className="font-tabular font-semibold cr-tone-accent">{i + 1}.</span>
                <span>
                  <span className="font-semibold">{c.categoryName}.</span> {CATEGORY_BOTTLENECK_COPY[c.categoryName] ?? ""}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {buildInfo && supportInfo ? (
          <>
            <div className="flex flex-col gap-2">
              <p className="section-label">What we recommend</p>
              <p className="text-[14px] leading-relaxed text-[var(--text)]">
                {redactPriceMentions(assessment.build_recommendation_reasoning ?? "", pricingReleased)}
              </p>
            </div>
            {pricingReleased ? (
              <Card className="cr-avoid-break flex flex-col gap-1">
                <p className="section-label">What it costs, and what it produces</p>
                <p className="text-[14px] leading-relaxed text-[var(--text)]">
                  {buildInfo.priceLabel} to build {buildInfo.label.replace(" Build", "")}-level systems. {SUPPORT_SUBSCRIPTION_NAME} continues at{" "}
                  {supportInfo.priceLabel} after the first {STABILIZATION_PERIOD_DAYS} days, included in the build.{" "}
                  {firstYearValue !== null ? (
                    <>
                      Combined, that&apos;s <span className="font-semibold cr-tone-accent">{formatCurrency(firstYearValue)}</span> in year one.
                    </>
                  ) : null}
                </p>
              </Card>
            ) : (
              <PricingGateCard label="What it costs, and what it produces" />
            )}
          </>
        ) : null}
      </section>

      {/* 3. HOW THIS WAS MEASURED */}
      <section className="cr-page-break flex flex-col gap-4 py-10">
        <SectionHeading eyebrow="Methodology" title="How this was measured" />
        <p className="text-[14px] leading-relaxed text-[var(--text)]">{WEIGHTING_RATIONALE}</p>
        <Card className="cr-avoid-break flex flex-col gap-1.5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-2">
            {byWeight.map((c) => (
              <div key={c.categoryId} className="flex items-center justify-between gap-3 text-[14px]">
                <span className="text-[var(--text)]">{c.categoryName}</span>
                <span className="font-tabular cr-tone-accent">{c.weight}</span>
              </div>
            ))}
          </div>
        </Card>
        {notApplicableCount > 0 ? (
          <p className="text-[14px] text-[var(--muted)]">
            {notApplicableCount} question{notApplicableCount === 1 ? "" : "s"} on this assessment were marked not applicable to this business and
            were excluded from scoring entirely — never counted as a zero.
          </p>
        ) : null}
      </section>

      {/* 4. YOUR SCORE */}
      <section className="flex flex-col gap-5 py-10">
        <SectionHeading eyebrow="Result" title="Your score" />
        <Card strong className="cr-avoid-break flex flex-col items-center gap-3 py-10 text-center">
          <span className="font-tabular text-[64px] font-semibold leading-none cr-tone-accent">{score}</span>
          <span className="text-[12.5px] uppercase tracking-wide text-[var(--muted)]">out of 100</span>
          <span className="mt-2 text-[19px] font-semibold cr-tone-accent">{bandLabel ?? "—"}</span>
        </Card>

        <BandScale score={score} bands={bands} />
      </section>

      {/* 5. CATEGORY BREAKDOWN */}
      <section className="cr-page-break flex flex-col gap-4 py-10">
        <SectionHeading eyebrow="Detail" title="Category breakdown" />
        <CategoryBars
          categories={byWeight.map((c) => {
            const tone = categoryScoreTone(c.rawScore);
            const meaning = CATEGORY_SCORE_MEANING[c.categoryName];
            return {
              categoryId: c.categoryId,
              categoryName: c.categoryName,
              weight: c.weight,
              rawScore: c.rawScore,
              lowConfidence: c.lowConfidence,
              meaning: meaning ? (tone === "green" ? meaning.strong : tone === "yellow" ? meaning.developing : meaning.weak) : undefined,
            };
          })}
        />
      </section>

      {/* 6. YOUR THREE BIGGEST CONSTRAINTS */}
      <section className="cr-page-break flex flex-col gap-5 py-10">
        <SectionHeading eyebrow="The Heart Of This Report" title="Your three biggest constraints" />
        <div className="flex flex-col gap-6">
          {top3.map((c, i) => (
            <Card key={c.categoryId} strong className="cr-avoid-break flex flex-col gap-3">
              <div className="flex items-center gap-3">
                <span className="font-tabular text-[20px] font-semibold cr-tone-accent">#{i + 1}</span>
                <span className="text-[16px] font-semibold text-[var(--text)]">{c.categoryName}</span>
                <span className={cn("font-tabular text-[14px]", TONE_CLASS[categoryScoreTone(c.rawScore)])}>{c.rawScore.toFixed(1)} / 10</span>
              </div>
              <div>
                <p className="section-label">What we found</p>
                <p className="text-[14px] leading-relaxed text-[var(--text)]">{CATEGORY_BOTTLENECK_COPY[c.categoryName] ?? ""}</p>
              </div>
              <div>
                <p className="section-label">What it typically costs a business your size</p>
                <p className="text-[14px] leading-relaxed text-[var(--text)]">{CATEGORY_TYPICAL_COST[c.categoryName] ?? ""}</p>
              </div>
              <div>
                <p className="section-label">What fixing it involves</p>
                <p className="text-[14px] leading-relaxed text-[var(--text)]">{CATEGORY_FIX_INVOLVES[c.categoryName] ?? ""}</p>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* 7. THE BUSINESS PROFILE */}
      {hasBusinessProfile(financialProfile, businessPresence, workforce) ? (
        <section className="cr-page-break flex flex-col gap-4 py-10">
          <SectionHeading eyebrow="As Reported" title="The business profile" />
          <BusinessProfilePanels
            financialProfile={financialProfile}
            businessPresence={businessPresence}
            workforce={workforce}
            revenuePerEmployee={revenuePerEmployee}
            realHeadcount={realHeadcount}
          />
        </section>
      ) : null}

      {/* 8. RECOMMENDED PATH */}
      {buildInfo && supportInfo && effectiveScope ? (
        <section className="cr-page-break flex flex-col gap-4 py-10">
          <SectionHeading eyebrow="The Plan" title="Recommended path" />
          <Card strong className="cr-avoid-break flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[19px] font-semibold cr-tone-accent">{buildInfo.label}</p>
              <p className="text-[19px] font-semibold text-[var(--text)]">{pricingReleased ? buildInfo.priceLabel : PRICING_HIDDEN_INLINE}</p>
            </div>
            <p className="text-[14px] text-[var(--muted)]">Timeline: {buildInfo.timeline}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="section-label">Included</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {effectiveScope.included.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--text)]">
                      <span className="cr-tone-green">✓</span>
                      <span>{redactPriceMentions(item, pricingReleased)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="section-label">Excluded</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {effectiveScope.excluded.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--muted)]">
                      <span className="cr-tone-red">✕</span>
                      <span>{redactPriceMentions(item, pricingReleased)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          <Card className="cr-avoid-break flex flex-col gap-2">
            <p className="section-label">{SUPPORT_SUBSCRIPTION_NAME}</p>
            <p className="text-[14px] leading-relaxed text-[var(--text)]">
              Included with the build — the first {STABILIZATION_PERIOD_DAYS} days are covered to stabilize the new systems. After that, it
              continues at <span className="font-semibold cr-tone-accent">{supportInfo.label}</span>{" "}
              ({pricingReleased ? supportInfo.priceLabel : PRICING_HIDDEN_INLINE}), starting{" "}
              {firstBillingDate ? formatLongDate(firstBillingDate) : `${STABILIZATION_PERIOD_DAYS} days after handover`}.
            </p>
            <div className="grid grid-cols-2 gap-3 border-y border-[var(--hairline)] py-3 sm:grid-cols-4">
              <div>
                <p className="section-label">Seats</p>
                <p className="text-[14px] text-[var(--text)]">{supportInfo.includedSeats !== null ? `${supportInfo.includedSeats} included` : "Unlimited"}</p>
              </div>
              <div>
                <p className="section-label">Extra seat</p>
                <p className="text-[14px] text-[var(--text)]">
                  {supportInfo.extraSeatRate === null ? "—" : pricingReleased ? `$${supportInfo.extraSeatRate}/mo` : PRICING_HIDDEN_INLINE}
                </p>
              </div>
              <div>
                <p className="section-label">Included hours</p>
                <p className="text-[14px] text-[var(--text)]">{supportInfo.includedHoursPerMonth !== null ? `${supportInfo.includedHoursPerMonth}/mo` : "—"}</p>
              </div>
              <div>
                <p className="section-label">Response time</p>
                <p className="text-[14px] text-[var(--text)]">{supportInfo.responseTime}</p>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <p className="section-label">Keeping it running</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {supportInfo.scope.keepingItRunning.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--text)]">
                      <span className="cr-tone-green">✓</span>
                      <span>{redactPriceMentions(item, pricingReleased)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="section-label">Keeping it current</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {supportInfo.scope.keepingItCurrent.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--text)]">
                      <span className="cr-tone-green">✓</span>
                      <span>{redactPriceMentions(item, pricingReleased)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="section-label">Keeping it used</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {supportInfo.scope.keepingItUsed.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--text)]">
                      <span className="cr-tone-green">✓</span>
                      <span>{redactPriceMentions(item, pricingReleased)}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="section-label">Access</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {supportInfo.scope.access.map((item) => (
                    <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--text)]">
                      <span className="cr-tone-green">✓</span>
                      <span>{redactPriceMentions(item, pricingReleased)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>

          {effectiveSupportTier && effectiveSupportTier !== "custom" && !pricingReleased ? (
            <PricingGateCard label="The Support Ladder" />
          ) : effectiveSupportTier && effectiveSupportTier !== "custom" ? (
            <Card className="flex flex-col gap-4">
              <div>
                <p className="section-label">The Support Ladder</p>
                <p className="mt-1 text-[14px] leading-relaxed text-[var(--text)]">
                  {supportInfo.label} is the recommended tier for {orgName}. Here&apos;s the full ladder — what&apos;s below, what&apos;s above, and why each
                  step costs what it costs.
                </p>
              </div>
              <div className="flex flex-col gap-3">
                {SUPPORT_LADDER.map((tier, i) => {
                  const info = SUPPORT_TIER_INFO[tier];
                  const value = getSupportTierValueJustification(tier);
                  const isTheirs = tier === effectiveSupportTier;
                  const nextTier = SUPPORT_LADDER[i + 1];
                  return (
                    <div key={tier} className="flex flex-col gap-2">
                      <Card
                        strong={isTheirs}
                        className={cn("cr-avoid-break flex flex-col gap-3", isTheirs && "border-2 border-[var(--mark)]")}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[18px] font-semibold cr-tone-accent">
                            {info.label} <span className="text-[14px] font-normal text-[var(--text)]">· {info.priceLabel}</span>
                          </p>
                          {isTheirs ? <Badge tone="accent">Your tier</Badge> : null}
                        </div>
                        <div className="grid grid-cols-2 gap-3 border-y border-[var(--hairline)] py-2.5 sm:grid-cols-4">
                          <div>
                            <p className="section-label">Seats</p>
                            <p className="text-[14px] text-[var(--text)]">{info.includedSeats !== null ? `${info.includedSeats} included` : "Unlimited"}</p>
                          </div>
                          <div>
                            <p className="section-label">Extra seat</p>
                            <p className="text-[14px] text-[var(--text)]">{info.extraSeatRate !== null ? `$${info.extraSeatRate}/mo` : "—"}</p>
                          </div>
                          <div>
                            <p className="section-label">Included hours</p>
                            <p className="text-[14px] text-[var(--text)]">{info.includedHoursPerMonth !== null ? `${info.includedHoursPerMonth}/mo` : "—"}</p>
                          </div>
                          <div>
                            <p className="section-label">Response time</p>
                            <p className="text-[14px] text-[var(--text)]">{info.responseTime}</p>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                          <div>
                            <p className="section-label">What this costs otherwise</p>
                            <ul className="mt-1 flex flex-col gap-0.5 text-[12.5px] leading-relaxed text-[var(--muted)]">
                              <li>Hosting &amp; infrastructure: {formatCurrency(value.hostingInfra)}/mo</li>
                              <li>Software licenses replaced: {formatCurrency(value.softwareLicenses)}/mo</li>
                              <li>
                                {value.hoursEquivalent} hrs/mo of dev time @ {formatCurrency(value.hourlyRate)}/hr: {formatCurrency(value.hoursValue)}/mo
                              </li>
                            </ul>
                            <p className="mt-1.5 text-[14px] font-semibold text-[var(--text)]">
                              Market value: {formatCurrency(value.marketTotal)}/mo
                            </p>
                            {value.costPerUser !== null ? (
                              <p className="mt-1 text-[12.5px] leading-relaxed text-[var(--muted)]">
                                Works out to {formatCurrency(value.costPerUser)}/user/mo — below the {formatCurrency(MANAGED_IT_PER_USER_RANGE.low)}-
                                {formatCurrency(MANAGED_IT_PER_USER_RANGE.high)}/user/mo managed-IT market range.
                              </p>
                            ) : null}
                          </div>
                          <div>
                            <p className="section-label">Who this is for</p>
                            <p className="text-[12.5px] leading-relaxed text-[var(--text)]">{value.whoFor}</p>
                          </div>
                          <div>
                            <p className="section-label">When you outgrow it</p>
                            <p className="text-[12.5px] leading-relaxed text-[var(--text)]">{value.outgrowSignal}</p>
                          </div>
                        </div>
                      </Card>
                      {nextTier && SUPPORT_TIER_INFO[nextTier].whatsNewFromPreviousTier ? (
                        <div className="cr-avoid-break flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pl-3 text-[12.5px] leading-relaxed">
                          <span className="font-semibold cr-tone-accent">
                            +{formatCurrency((SUPPORT_TIER_INFO[nextTier].price ?? 0) - (info.price ?? 0))}/mo →
                          </span>
                          <span className="text-[var(--muted)]">
                            {(SUPPORT_TIER_INFO[nextTier].whatsNewFromPreviousTier ?? []).join("; ")}
                          </span>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}

          {!pricingReleased ? (
            <PricingGateCard label="Available Add-ons" />
          ) : (
          <Card className="flex flex-col gap-4">
            <div>
              <p className="section-label">Available Add-ons</p>
              <p className="mt-1 text-[14px] leading-relaxed text-[var(--text)]">
                These attach to any tier above, billed monthly unless noted otherwise.
              </p>
            </div>
            <ul className="flex flex-col gap-2">
              {FLAT_FEE_ADD_ONS.map((addOn) => (
                <li key={addOn.name} className="cr-avoid-break flex items-start justify-between gap-3 border-b border-[var(--hairline)] pb-2 text-[14px] leading-relaxed last:border-b-0 last:pb-0">
                  <span className="text-[var(--text)]">
                    <span className="font-semibold">{addOn.name}.</span> {addOn.description}
                  </span>
                  <span className="shrink-0 whitespace-nowrap font-semibold cr-tone-accent">{addOn.priceLabel}</span>
                </li>
              ))}
            </ul>

            <div className="cr-avoid-break mt-2 flex flex-col gap-2 border-t border-[var(--hairline)] pt-4">
              <p className="section-label">Virtual Assistant Staffing</p>
              <p className="text-[14px] leading-relaxed text-[var(--text)]">
                <span className="font-semibold cr-tone-accent">{VA_ASSIGNMENT_FEE_LABEL}.</span> {VA_ASSIGNMENT_FEE_DESCRIPTION} Then billed hourly for
                actual hours worked, {VA_MINIMUM_HOURS_PER_WEEK} hours/week minimum per VA:
              </p>
              <ul className="mt-1 grid grid-cols-1 gap-x-6 gap-y-1 sm:grid-cols-2">
                {VA_ROLES.map((role) => (
                  <li key={role.name} className="flex items-center justify-between gap-3 text-[14px] text-[var(--text)]">
                    <span>{role.name}</span>
                    <span className="font-tabular cr-tone-accent">${role.hourlyRate}/hr</span>
                  </li>
                ))}
              </ul>
              <ul className="mt-2 flex flex-col gap-1.5">
                {VA_TERMS.map((term) => (
                  <li key={term} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
                    <span className="cr-tone-accent">—</span>
                    <span>{term}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
          )}

          {firstYearValue !== null ? (
            pricingReleased ? (
              <Card strong className="cr-avoid-break flex flex-col items-center gap-1 py-6 text-center">
                <p className="section-label">Combined First-Year Investment</p>
                <p className="font-tabular text-[30px] font-semibold cr-tone-accent">{formatCurrency(firstYearValue)}</p>
                <p className="text-[12.5px] text-[var(--muted)]">
                  {buildInfo.priceLabel} build + {formatCurrency((supportInfo.price ?? 0) * 9)} subscription (9 billed months after the included
                  period)
                </p>
              </Card>
            ) : (
              <PricingGateCard label="Combined First-Year Investment" />
            )
          ) : null}
        </section>
      ) : null}

      {/* SCOPE OF WORK — generated from this assessment's own bottleneck order, capped by what the recommended tier actually covers. */}
      {scopePlan ? (
        <section className="cr-page-break flex flex-col gap-5 py-10">
          <SectionHeading eyebrow="Generated From Your Assessment" title="Scope of work" />
          <p className="text-[14px] leading-relaxed text-[var(--text)]">
            The order below isn&apos;t generic — it follows your own bottleneck ranking from this assessment, so what gets built first is
            whatever is actually holding {orgName} back the most, capped by what {buildInfo?.label} covers.
          </p>

          <div className="cr-avoid-break flex flex-col gap-2">
            <p className="section-label">The shape of it — {scopePlan.totalWeeks} weeks</p>
            <div className="flex h-8 w-full overflow-hidden rounded-[var(--radius-sm)] border border-[var(--hairline-strong)]">
              {scopePlan.phases.map((p) => {
                const weeks = p.weekEnd - p.weekStart + 1;
                const width = (weeks / scopePlan.totalWeeks) * 100;
                return (
                  <div
                    key={p.phaseNumber}
                    className={cn(
                      "flex items-center justify-center border-r border-[var(--hairline)] px-1 text-center text-[12.5px] font-medium leading-tight last:border-r-0",
                      p.kind === "scope-lock" && "bg-[var(--muted)] text-[var(--ground)]",
                      p.kind === "bottleneck" && "bg-[var(--mark)] text-[var(--ground)]",
                      p.kind === "portal" && "bg-[var(--accent-text)] text-[var(--ground)]",
                      p.kind === "handover" && "bg-[var(--green)] text-[var(--text)]"
                    )}
                    style={{ width: `${width}%` }}
                  >
                    {weeks >= 2 ? `W${p.weekStart}-${p.weekEnd}` : `W${p.weekStart}`}
                  </div>
                );
              })}
            </div>
            <div className="flex w-full text-[12.5px] text-[var(--muted)]">
              {scopePlan.phases.map((p) => {
                const weeks = p.weekEnd - p.weekStart + 1;
                const width = (weeks / scopePlan.totalWeeks) * 100;
                return (
                  <div key={p.phaseNumber} className="px-0.5 text-center leading-tight" style={{ width: `${width}%` }}>
                    {p.name}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {scopePlan.phases.map((p) => (
              <Card key={p.phaseNumber} className="cr-avoid-break flex flex-col gap-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[14.5px] font-semibold text-[var(--text)]">
                    Phase {p.phaseNumber} — {p.name}
                  </p>
                  <Badge tone="neutral">{p.weekStart === p.weekEnd ? `Week ${p.weekStart}` : `Weeks ${p.weekStart}-${p.weekEnd}`}</Badge>
                </div>
                {p.kind === "bottleneck" && p.categoryScore !== undefined ? (
                  <p className="text-[12.5px] text-[var(--muted)]">
                    Your #{p.phaseNumber - 1} ranked constraint — {p.categoryName} scored {p.categoryScore.toFixed(1)}/10 on this assessment.
                  </p>
                ) : null}
                <div>
                  <p className="section-label">{p.kind === "bottleneck" || p.kind === "portal" ? "What we build" : "What we do"}</p>
                  <ul className="mt-1 flex flex-col gap-1">
                    {p.whatWeDo.map((item) => (
                      <li key={item} className="flex items-start gap-2 text-[14px] leading-relaxed text-[var(--text)]">
                        <span className="cr-tone-accent">—</span>
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <p className="section-label">What you get at the end of this phase</p>
                  <p className="text-[14px] leading-relaxed text-[var(--text)]">{p.whatYouGet}</p>
                </div>
                {p.whatWeNeed ? (
                  <div>
                    <p className="section-label">What we need from you</p>
                    <p className="text-[14px] leading-relaxed text-[var(--muted)]">{p.whatWeNeed}</p>
                  </div>
                ) : null}
              </Card>
            ))}
          </div>

          {buildInfo ? (
            <p className="cr-avoid-break text-[14px] font-medium leading-relaxed text-[var(--text)]">
              This is what your {pricingReleased ? buildInfo.priceLabel : "recommended"} build covers — {scopePlan.totalWeeks} weeks from kickoff
              to handover, addressing your constraints in the order they&apos;re actually holding {orgName} back.
            </p>
          ) : null}
        </section>
      ) : buildInfo?.label === "Custom Build" ? (
        <section className="cr-page-break flex flex-col gap-3 py-10">
          <SectionHeading eyebrow="Generated From Your Assessment" title="Scope of work" />
          <p className="text-[14px] leading-relaxed text-[var(--text)]">
            A Custom Build is scoped and quoted individually rather than following the fixed-tier phase structure above — the specific phases,
            timeline, and deliverables will be defined once scope is finalized with you directly.
          </p>
        </section>
      ) : null}

      {/* 9. WHAT HAPPENS NEXT */}
      <section className="flex flex-col gap-4 py-10">
        <SectionHeading eyebrow="Moving Forward" title="What happens next" />
        <Card className="cr-avoid-break flex flex-col gap-3">
          {NEXT_STEPS.map((step, i) => (
            <div key={step} className="flex items-start gap-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--mark)] font-tabular text-[12.5px] font-semibold cr-tone-accent">
                {i + 1}
              </span>
              <p className="text-[14px] leading-relaxed text-[var(--text)]">{step}</p>
            </div>
          ))}
        </Card>
      </section>

      {/* 10. BACK PAGE */}
      <section className="cr-page-break cr-cover flex flex-col items-center justify-center gap-6 py-24 text-center">
        <BrandMark size="lg" />
        <div className="flex flex-col items-center gap-1.5">
          <p className="text-[16px] font-semibold text-[var(--text)]">{VERUS_CONTACT.companyName}</p>
          <p className="text-[14px] cr-tone-accent">{VERUS_CONTACT.website}</p>
          <p className="text-[14px] text-[var(--muted)]">{VERUS_CONTACT.cta}</p>
        </div>
        <p className="mt-4 text-[12.5px] uppercase tracking-wide text-[var(--muted)]">Confidential — prepared for {orgName}</p>
      </section>
    </div>
  );
}
