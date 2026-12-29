// Assembles a proposal's editable text, from a completed full Business
// Assessment (Stage 31) or from a finished free assessment (Stage 58).
// Pure. Every field becomes a plain, freely-editable column. After that,
// only a change of build size, support tier or price touches the text, and
// only in sections nobody has edited (followTiers below).

import { CATEGORY_BOTTLENECK_COPY } from "@/modules/assessments/bottleneckCopy";
import { CATEGORY_TYPICAL_COST, CATEGORY_FIX_INVOLVES } from "@/modules/assessments/reportCopy";
import { BUILD_TIER_INFO, SUPPORT_TIER_INFO, DEFAULT_SUPPORT_TIER_FOR_BUILD, supportScopeLine, STABILIZATION_PERIOD_DAYS, type BuildTier, type SupportTier } from "@/modules/assessments/buildTiers";
import { FIRST_FIX, weakestAreas } from "@/modules/assessments/freeAssessment";
import { formatCurrency } from "@/shared/format";
import { getEffectiveBuildScope } from "@/modules/assessments/effectiveScope";
import { computeScopeOfWork } from "@/modules/assessments/scopeOfWork";
import type { AssessmentReport, OperationalNeeds } from "@/modules/assessments/types";
import { NEXT_STEPS } from "./documentText";
import { firstYearValueFor } from "./prices";
import type { ProposalSource } from "./types";

export type GeneratedProposalContent = {
  companyName: string;
  enterpriseScore: number | null;
  bandLabel: string | null;
  constraintsText: string;
  buildTier: BuildTier | null;
  recommendationText: string;
  scopeOfWorkText: string;
  includedText: string;
  excludedText: string;
  timelineText: string;
  buildPrice: number | null;
  supportTier: SupportTier | null;
  supportPriceLabel: string | null;
  firstYearValue: number | null;
  investmentNotes: string;
  verusResponsibilitiesText: string;
  clientResponsibilitiesText: string;
  nextStepsText: string;
};

const VERUS_RESPONSIBILITIES = [
  "Deliver the scope of work above, on the timeline stated, communicating any real change before it happens.",
  "Provide a single point of contact for the duration of the build.",
  "Train the team on everything built, and document it so it doesn't depend on any one person's memory.",
  "Keep the Software, Systems & Support subscription running once handover happens.",
].join("\n");

const CLIENT_RESPONSIBILITIES = [
  "Provide timely access to the systems, accounts, and information needed to do the work.",
  "Make decisions and give feedback within the timeframes agreed during scope lock.",
  "Make the team available for training as each phase is delivered.",
  "Pay according to the terms in this proposal.",
].join("\n");

/** What the tier-dependent text is written from. `ranked` is the order the build works through. */
export type ProposalBasis = {
  source: ProposalSource;
  score: number | null;
  band: string | null;
  ranked: { categoryName: string; rawScore: number }[];
  operationalNeeds: OperationalNeeds | null;
};

export function basisFrom(report: AssessmentReport, source: ProposalSource): ProposalBasis {
  const ranked = source === "free_assessment" ? weakestAreas(report.categoryScores) : [...report.categoryScores].sort((a, b) => a.bottleneckRank - b.bottleneckRank).slice(0, 3);
  return { source, score: report.assessment.enterprise_score, band: report.bandLabel, ranked, operationalNeeds: report.operationalNeeds };
}

export type TierFields = {
  recommendationText: string;
  scopeOfWorkText: string;
  includedText: string;
  excludedText: string;
  timelineText: string;
  supportPriceLabel: string | null;
  firstYearValue: number | null;
  investmentNotes: string;
};

/** Everything that depends on the build size, the support tier or the price. */
export function tierFields(basis: ProposalBasis, buildTier: BuildTier | null, supportTier: SupportTier | null, buildPrice: number | null): TierFields {
  const fields: TierFields = {
    recommendationText: "",
    scopeOfWorkText: "",
    includedText: "",
    excludedText: "",
    timelineText: "",
    supportPriceLabel: supportTier ? SUPPORT_TIER_INFO[supportTier].priceLabel : null,
    firstYearValue: firstYearValueFor(buildPrice, supportTier),
    investmentNotes: investmentNoteFor(supportTier),
  };
  if (!buildTier) return fields;

  const info = BUILD_TIER_INFO[buildTier];
  const priceLabel = buildPrice === null || buildPrice === info.price ? info.priceLabel : formatCurrency(buildPrice);
  const forCompanies = info.forCompanies.replace(/\.$/, "");
  const first = basis.ranked[0]?.categoryName ?? "—";
  fields.recommendationText = [
    `We recommend the ${info.label} (${priceLabel}) — built for ${forCompanies.charAt(0).toLowerCase()}${forCompanies.slice(1)}.`,
    basis.source === "free_assessment"
      ? `Your free assessment score is ${basis.score ?? "—"} out of 100 (${basis.band ?? "—"}), and your weakest area is ${first} — this build starts there.`
      : `Based on your assessment, your enterprise score is ${basis.score ?? "—"} out of 100 (${basis.band ?? "—"}), and your biggest constraint is ${first} — this build starts there.`,
  ].join(" ");

  const scope = getEffectiveBuildScope(buildTier, basis.operationalNeeds);
  // The last line names the support plan after the build: it must be this proposal's own.
  const included = supportTier ? [...scope.included.slice(0, -1), supportScopeLine(supportTier)] : scope.included;
  fields.includedText = included.map((i) => `• ${i}`).join("\n");
  fields.excludedText = scope.excluded.map((i) => `• ${i}`).join("\n");
  fields.timelineText = `${info.timeline}.`;

  const plan = computeScopeOfWork(buildTier, basis.ranked, basis.operationalNeeds);
  if (plan) {
    fields.scopeOfWorkText = plan.phases
      .map((p) => {
        const weekLabel = p.weekStart === p.weekEnd ? `Week ${p.weekStart}` : `Weeks ${p.weekStart}-${p.weekEnd}`;
        const lines = [`${p.name} (${weekLabel})`, ...p.whatWeDo.map((d) => `• ${d}`)];
        if (p.whatYouGet) lines.push(`What you get: ${p.whatYouGet}`);
        return lines.join("\n");
      })
      .join("\n\n");
  }
  return fields;
}

function constraintsFor(basis: ProposalBasis): string {
  return basis.ranked
    .map((c, i) => {
      const lines = [`#${i + 1} ${c.categoryName} (${c.rawScore.toFixed(1)} / 10)`];
      if (basis.source === "free_assessment") {
        if (CATEGORY_BOTTLENECK_COPY[c.categoryName]) lines.push(`What it costs you: ${CATEGORY_BOTTLENECK_COPY[c.categoryName]}`);
        if (FIRST_FIX[c.categoryName]) lines.push(`What we would fix first: ${FIRST_FIX[c.categoryName]}`);
        return lines.join("\n");
      }
      const found = CATEGORY_BOTTLENECK_COPY[c.categoryName];
      const cost = CATEGORY_TYPICAL_COST[c.categoryName];
      const fix = CATEGORY_FIX_INVOLVES[c.categoryName];
      if (found) lines.push(found);
      if (cost) lines.push(`What it typically costs a business your size: ${cost}`);
      if (fix) lines.push(`What fixing it involves: ${fix}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

/** `tiers` is given for a free assessment, which carries no recommendation of its own. */
export function generateProposalContent(report: AssessmentReport, source: ProposalSource = "full_assessment", tiers?: { buildTier: BuildTier; supportTier: SupportTier }): GeneratedProposalContent {
  const { assessment } = report;
  const buildTier = tiers?.buildTier ?? ((assessment.build_tier_override ?? assessment.recommended_build_tier) as BuildTier | null);
  const supportTier = tiers?.supportTier ?? ((assessment.support_tier_override ?? assessment.recommended_support_tier ?? (buildTier ? DEFAULT_SUPPORT_TIER_FOR_BUILD[buildTier] : null)) as SupportTier | null);
  const basis = basisFrom(report, source);
  const buildPrice = buildTier ? BUILD_TIER_INFO[buildTier].price : null;

  return {
    companyName: report.orgName,
    enterpriseScore: assessment.enterprise_score,
    bandLabel: report.bandLabel,
    constraintsText: constraintsFor(basis),
    buildTier,
    buildPrice,
    supportTier,
    ...tierFields(basis, buildTier, supportTier, buildPrice),
    verusResponsibilitiesText: VERUS_RESPONSIBILITIES,
    clientResponsibilitiesText: CLIENT_RESPONSIBILITIES,
    nextStepsText: NEXT_STEPS.join("\n"),
  };
}

export type TieredValues = { buildTier: BuildTier | null; supportTier: SupportTier | null; buildPrice: number | null } & TierFields;

/**
 * Saving a proposal whose build size, support tier or price changed. A new
 * build size brings its own price unless a different one was typed. Every
 * other tier-dependent field follows the change if it still holds what was
 * generated for the old choice; anything staff wrote stays as they wrote it.
 */
export function followTiers(basis: ProposalBasis | null, stored: TieredValues, submitted: TieredValues): TieredValues {
  const next = { ...submitted };
  if (next.buildTier && next.buildTier !== stored.buildTier && next.buildPrice === stored.buildPrice) next.buildPrice = BUILD_TIER_INFO[next.buildTier].price;
  if (next.buildTier === stored.buildTier && next.supportTier === stored.supportTier && next.buildPrice === stored.buildPrice) return next;

  const empty: ProposalBasis = { source: "free_assessment", score: null, band: null, ranked: [], operationalNeeds: null };
  const before = tierFields(basis ?? empty, stored.buildTier, stored.supportTier, stored.buildPrice);
  const after = tierFields(basis ?? empty, next.buildTier, next.supportTier, next.buildPrice);
  const same = (a: string | null, b: string | null) => (a ?? "").trim() === (b ?? "").trim();
  if (submitted.firstYearValue === stored.firstYearValue) next.firstYearValue = after.firstYearValue;
  if (same(submitted.supportPriceLabel, stored.supportPriceLabel)) next.supportPriceLabel = after.supportPriceLabel;
  if (same(submitted.investmentNotes, before.investmentNotes)) next.investmentNotes = after.investmentNotes;
  if (basis) for (const key of ["recommendationText", "scopeOfWorkText", "includedText", "excludedText", "timelineText"] as const) if (same(submitted[key], before[key])) next[key] = after[key];
  return next;
}

export function investmentNoteFor(supportTier: SupportTier | null): string {
  if (!supportTier) return "";
  const info = SUPPORT_TIER_INFO[supportTier];
  return `The Software, Systems & Support Subscription is included with your build — the first ${STABILIZATION_PERIOD_DAYS} days are covered to stabilize the new systems. After that, it continues at ${info.label} (${info.priceLabel}).`;
}
