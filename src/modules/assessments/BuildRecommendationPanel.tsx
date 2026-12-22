"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/shared/ui/Card";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Select } from "@/shared/ui/FormField";
import { formatDate, formatCurrency } from "@/shared/format";
import {
  BUILD_TIERS,
  BUILD_TIER_INFO,
  SUPPORT_TIERS,
  SUPPORT_TIER_INFO,
  SUPPORT_SUBSCRIPTION_NAME,
  STABILIZATION_PERIOD_DAYS,
  computeFirstBillingDate,
  type BuildTier,
  type SupportTier,
} from "./buildTiers";
import { getEffectiveBuildScope } from "./effectiveScope";
import { redactPriceMentions, PRICING_HIDDEN_INLINE, PRICING_HIDDEN_MESSAGE } from "./pricingGate";
import type { OperationalNeeds } from "./types";

function ScopeList({ title, items, tone }: { title: string; items: string[]; tone: "green" | "red" }) {
  return (
    <div className="flex flex-col gap-1.5">
      <p className="section-label">{title}</p>
      <ul className="flex flex-col gap-1">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[var(--muted)]">
            <span className={tone === "green" ? "text-[var(--green)]" : "text-[var(--red)]"}>{tone === "green" ? "✓" : "✕"}</span>
            <span>{item}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Full-assessment-only (never rendered for a quick scan — see
 * AssessmentReportView, which is itself never used for quick_scan). Shows
 * the recommended build + support tier with reasoning and scope, and, for
 * staff, a control to override either one — recorded with who/when.
 *
 * Stage 14: the subscription is bundled with every build, not an optional
 * add-on — this panel frames it as "what keeps running and when it starts
 * billing," never as a separate purchase decision.
 */
export function BuildRecommendationPanel({
  assessmentId,
  recommendedBuildTier,
  buildReasoning,
  recommendedSupportTier,
  supportReasoning,
  buildTierOverride,
  buildTierOverrideByName,
  buildTierOverrideAt,
  supportTierOverride,
  supportTierOverrideByName,
  supportTierOverrideAt,
  operationalNeeds,
  handoverDate,
  pricingReleased,
  canEdit,
}: {
  assessmentId: string;
  recommendedBuildTier: BuildTier | null;
  buildReasoning: string | null;
  recommendedSupportTier: SupportTier | null;
  supportReasoning: string | null;
  buildTierOverride: BuildTier | null;
  buildTierOverrideByName: string | null;
  buildTierOverrideAt: string | null;
  supportTierOverride: SupportTier | null;
  supportTierOverrideByName: string | null;
  supportTierOverrideAt: string | null;
  operationalNeeds: OperationalNeeds | null;
  /** Stage 9 — the linked build package's real handover_date, if one exists and has been set. Drives a real first-billing date instead of the generic "N days after handover" phrasing. */
  handoverDate: string | null;
  /** Stage 22 — off by default. Staff (canEdit) always sees full pricing regardless; this only gates the view for a non-staff viewer (a client_owner/client_user, or the public share link, which never has canEdit). */
  pricingReleased: boolean;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [buildSelect, setBuildSelect] = useState<BuildTier | "">(buildTierOverride ?? recommendedBuildTier ?? "");
  const [supportSelect, setSupportSelect] = useState<SupportTier | "">(supportTierOverride ?? recommendedSupportTier ?? "");
  const [saving, setSaving] = useState<"build" | "support" | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!recommendedBuildTier || !recommendedSupportTier) {
    return null;
  }

  const effectiveBuildTier = buildTierOverride ?? recommendedBuildTier;
  const effectiveSupportTier = supportTierOverride ?? recommendedSupportTier;
  // Driven by the LIVE select value, not the persisted override — so
  // picking a different tier updates the price/scope/exclusions
  // immediately, before (and regardless of whether) it's saved.
  const displayedBuildTier = buildSelect || effectiveBuildTier;
  const displayedSupportTier = supportSelect || effectiveSupportTier;
  const buildInfo = BUILD_TIER_INFO[displayedBuildTier];
  const supportInfo = SUPPORT_TIER_INFO[displayedSupportTier];
  // The actual scope for THIS client — the tier's static list plus a
  // portal deliverable (if needed) and one named line per automation
  // task they asked for. Live off displayedBuildTier, same as everything
  // else in this panel.
  const effectiveScope = getEffectiveBuildScope(displayedBuildTier, operationalNeeds);
  const buildSelectDirty = displayedBuildTier !== effectiveBuildTier;
  const supportSelectDirty = displayedSupportTier !== effectiveSupportTier;
  const showPricing = canEdit || pricingReleased;
  const firstBillingDate = computeFirstBillingDate(handoverDate);
  // Live off the same displayed tiers as the scope lists — updates
  // immediately as either dropdown changes, saved or not.
  const firstYearValue = buildInfo.price !== null && supportInfo.price !== null ? buildInfo.price + supportInfo.price * 9 : null;

  async function saveOverride(kind: "build" | "support", value: string) {
    setSaving(kind);
    setError(null);
    const recommended = kind === "build" ? recommendedBuildTier : recommendedSupportTier;
    const overrideValue = value === recommended ? null : value;
    const body = kind === "build" ? { build_tier_override: overrideValue } : { support_tier_override: overrideValue };
    try {
      const res = await fetch(`/api/assessments/${assessmentId}/build-recommendation/override`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const payload = await res.json().catch(() => ({}));
        setError(payload.error ?? "Could not save the override.");
        return;
      }
      router.refresh();
    } catch {
      setError("Could not save the override — check your connection.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card strong className="flex flex-col gap-1">
        <p className="section-label">First-Year Value</p>
        {!showPricing ? (
          <p className="text-[13px] italic text-[var(--muted)]">{PRICING_HIDDEN_MESSAGE}</p>
        ) : firstYearValue !== null ? (
          <>
            <p className="font-tabular text-[24px] font-semibold text-[var(--gold-light)]">{formatCurrency(firstYearValue)}</p>
            <p className="text-[11.5px] text-[var(--muted)]">
              {buildInfo.priceLabel} build + {formatCurrency((supportInfo.price ?? 0) * 9)} subscription (9 billed months, after the{" "}
              {STABILIZATION_PERIOD_DAYS}-day included period)
            </p>
          </>
        ) : (
          <p className="text-[13px] text-[var(--muted)]">Quoted once the Custom scope is finalized.</p>
        )}
      </Card>

      <Card strong className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="section-label">Build Recommendation</p>
            <p className="mt-1 text-[19px] font-semibold text-[var(--gold-light)]">
              {buildInfo.label} <span className="text-[15px] font-normal text-[var(--cream)]">· {showPricing ? buildInfo.priceLabel : PRICING_HIDDEN_INLINE}</span>
            </p>
          </div>
          {buildSelectDirty ? (
            <Badge tone="yellow">Unsaved selection</Badge>
          ) : buildTierOverride ? (
            <Badge tone="yellow">Overridden</Badge>
          ) : (
            <Badge tone="gold">Recommended</Badge>
          )}
        </div>

        {buildSelectDirty ? (
          <p className="text-[11.5px] text-[var(--yellow)]">
            Previewing {BUILD_TIER_INFO[displayedBuildTier].label} — not saved yet. Recommended: {BUILD_TIER_INFO[recommendedBuildTier].label} (
            {BUILD_TIER_INFO[recommendedBuildTier].priceLabel}).
          </p>
        ) : buildTierOverride ? (
          <p className="text-[11.5px] text-[var(--muted)]">
            {showPricing ? (
              <>
                Recommended: {BUILD_TIER_INFO[recommendedBuildTier].label} ({BUILD_TIER_INFO[recommendedBuildTier].priceLabel}) — overridden to{" "}
                {BUILD_TIER_INFO[buildTierOverride].label}
              </>
            ) : (
              <>
                Overridden to {BUILD_TIER_INFO[buildTierOverride].label} from the recommended {BUILD_TIER_INFO[recommendedBuildTier].label}
              </>
            )}
            {buildTierOverrideByName ? ` by ${buildTierOverrideByName}` : ""}
            {buildTierOverrideAt ? ` on ${formatDate(buildTierOverrideAt)}` : ""}.
          </p>
        ) : null}

        <p className="text-[13px] leading-relaxed text-[var(--cream)]">{redactPriceMentions(buildReasoning ?? "", showPricing)}</p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ScopeList title="Included in scope" items={effectiveScope.included.map((t) => redactPriceMentions(t, showPricing))} tone="green" />
          <ScopeList title="Explicitly excluded" items={effectiveScope.excluded.map((t) => redactPriceMentions(t, showPricing))} tone="red" />
        </div>

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] pt-4">
            <span className="text-[11.5px] text-[var(--muted)]">Override tier:</span>
            <Select value={buildSelect} onChange={(e) => setBuildSelect(e.target.value as BuildTier)}>
              {BUILD_TIERS.map((t) => (
                <option key={t} value={t}>
                  {BUILD_TIER_INFO[t].label}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="secondary"
              loading={saving === "build"}
              disabled={!buildSelectDirty}
              onClick={() => buildSelect && saveOverride("build", buildSelect)}
            >
              Save
            </Button>
          </div>
        ) : null}
      </Card>

      <Card className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="section-label">{SUPPORT_SUBSCRIPTION_NAME}</p>
            <p className="mt-1 text-[11.5px] text-[var(--muted)]">Included with every build — what keeps running once it&apos;s handed off, not a separate purchase.</p>
            <p className="mt-2 text-[17px] font-semibold text-[var(--gold-light)]">
              {supportInfo.label} <span className="text-[13px] font-normal text-[var(--cream)]">· {showPricing ? supportInfo.priceLabel : PRICING_HIDDEN_INLINE}</span>
            </p>
          </div>
          {supportSelectDirty ? (
            <Badge tone="yellow">Unsaved selection</Badge>
          ) : supportTierOverride ? (
            <Badge tone="yellow">Overridden</Badge>
          ) : (
            <Badge tone="gold">Default tier</Badge>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 border-y border-[var(--hairline)] py-3 sm:grid-cols-2">
          <div>
            <p className="section-label">Covered in the build price</p>
            <p className="text-[13px] text-[var(--cream)]">First {STABILIZATION_PERIOD_DAYS} days — the stabilization period</p>
          </div>
          <div>
            <p className="section-label">First billing</p>
            <p className="text-[13px] text-[var(--cream)]">
              {firstBillingDate ? formatDate(firstBillingDate) : `${STABILIZATION_PERIOD_DAYS} days after build handover`}
            </p>
          </div>
        </div>

        {supportSelectDirty ? (
          <p className="text-[11.5px] text-[var(--yellow)]">
            Previewing {SUPPORT_TIER_INFO[displayedSupportTier].label} — not saved yet. Recommended: {SUPPORT_TIER_INFO[recommendedSupportTier].label} (
            {SUPPORT_TIER_INFO[recommendedSupportTier].priceLabel}).
          </p>
        ) : supportTierOverride ? (
          <p className="text-[11.5px] text-[var(--muted)]">
            {showPricing ? (
              <>
                Recommended: {SUPPORT_TIER_INFO[recommendedSupportTier].label} ({SUPPORT_TIER_INFO[recommendedSupportTier].priceLabel}) — overridden
                to {SUPPORT_TIER_INFO[supportTierOverride].label}
              </>
            ) : (
              <>
                Overridden to {SUPPORT_TIER_INFO[supportTierOverride].label} from the recommended {SUPPORT_TIER_INFO[recommendedSupportTier].label}
              </>
            )}
            {supportTierOverrideByName ? ` by ${supportTierOverrideByName}` : ""}
            {supportTierOverrideAt ? ` on ${formatDate(supportTierOverrideAt)}` : ""}.
          </p>
        ) : null}

        <p className="text-[13px] leading-relaxed text-[var(--cream)]">{redactPriceMentions(supportReasoning ?? "", showPricing)}</p>

        <div className="grid grid-cols-2 gap-3 border-y border-[var(--hairline)] py-3 sm:grid-cols-4">
          <div>
            <p className="section-label">Included seats</p>
            <p className="text-[13px] text-[var(--cream)]">
              {supportInfo.includedSeats !== null ? supportInfo.includedSeats : "Unlimited"}
            </p>
          </div>
          <div>
            <p className="section-label">Extra seat rate</p>
            <p className="text-[13px] text-[var(--cream)]">
              {supportInfo.extraSeatRate === null ? "—" : showPricing ? `$${supportInfo.extraSeatRate}/mo` : PRICING_HIDDEN_INLINE}
            </p>
          </div>
          <div>
            <p className="section-label">Included hours/mo</p>
            <p className="text-[13px] text-[var(--cream)]">{supportInfo.includedHoursPerMonth !== null ? supportInfo.includedHoursPerMonth : "—"}</p>
          </div>
          <div>
            <p className="section-label">Response time</p>
            <p className="text-[13px] text-[var(--cream)]">{supportInfo.responseTime}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <ScopeList title="Keeping it running" items={supportInfo.scope.keepingItRunning.map((t) => redactPriceMentions(t, showPricing))} tone="green" />
          <ScopeList title="Keeping it current" items={supportInfo.scope.keepingItCurrent.map((t) => redactPriceMentions(t, showPricing))} tone="green" />
          <ScopeList title="Keeping it used" items={supportInfo.scope.keepingItUsed.map((t) => redactPriceMentions(t, showPricing))} tone="green" />
          <ScopeList title="Access" items={supportInfo.scope.access.map((t) => redactPriceMentions(t, showPricing))} tone="green" />
        </div>

        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--hairline)] pt-4">
            <span className="text-[11.5px] text-[var(--muted)]">Override tier:</span>
            <Select value={supportSelect} onChange={(e) => setSupportSelect(e.target.value as SupportTier)}>
              {SUPPORT_TIERS.map((t) => (
                <option key={t} value={t}>
                  {SUPPORT_TIER_INFO[t].label}
                </option>
              ))}
            </Select>
            <Button
              type="button"
              variant="secondary"
              loading={saving === "support"}
              disabled={!supportSelectDirty}
              onClick={() => supportSelect && saveOverride("support", supportSelect)}
            >
              Save
            </Button>
          </div>
        ) : null}
      </Card>

      {error ? <p className="text-[12.5px] text-[var(--red)]">{error}</p> : null}
    </div>
  );
}
