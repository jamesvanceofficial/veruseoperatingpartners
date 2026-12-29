"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/shared/ui/Card";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { PROPOSAL_STATUSES, PAYMENT_TERMS } from "./types";
import { STATUS_LABELS, PAYMENT_TERMS_LABELS } from "./labels";
import type { PaymentTerms, Proposal } from "./types";
import { BUILD_TIER_INFO, SUPPORT_TIER_INFO, type BuildTier, type SupportTier } from "@/modules/assessments/buildTiers";
import { formatMoney } from "@/shared/format";
import { COUNT_RANGE, dueWords, PERCENT_RANGE, planLines, planOf } from "./paymentPlan";
import { MAX_PLATFORMS, PLATFORM_CHOICES } from "./platformProof";
import { firstYearValueFor } from "./prices";

/**
 * Every field here is an editable copy generated onto the proposal at
 * creation time; nothing here writes back to the source assessment. A new
 * build size or support tier recomputes the prices here from the tier
 * config, and on saving, the sections nobody has edited (followTiers).
 */
export function ProposalForm({ orgName, proposal }: { orgName: string; proposal: Proposal }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [buildTier, setBuildTier] = useState<BuildTier | "">(proposal.build_tier ?? "");
  const [supportTier, setSupportTier] = useState<SupportTier | "">(proposal.support_tier ?? "");
  const [buildPrice, setBuildPrice] = useState(String(proposal.build_price ?? ""));
  const [supportPriceLabel, setSupportPriceLabel] = useState(proposal.support_price_label ?? "");
  const [firstYearValue, setFirstYearValue] = useState(String(proposal.first_year_value ?? ""));
  const [terms, setTerms] = useState<PaymentTerms>(proposal.payment_terms);
  const [percent, setPercent] = useState(String(planOf(proposal).percent));
  const [count, setCount] = useState(String(planOf(proposal).count));
  const [platforms, setPlatforms] = useState<string[]>(proposal.platforms);
  const planLocked = proposal.status !== "draft";
  const priceOf = (value: string) => (value.trim() === "" || !Number.isFinite(Number(value)) ? null : Number(value));
  const wholeIn = (value: string, r: { min: number; max: number }) => (/^\d+$/.test(value) && Number(value) >= r.min && Number(value) <= r.max ? Number(value) : null);
  const plan = { terms, percent: wholeIn(percent, PERCENT_RANGE), count: wholeIn(count, COUNT_RANGE) };
  const lines = plan.percent !== null && plan.count !== null ? planLines(priceOf(buildPrice), { terms, percent: plan.percent, count: plan.count }) : [];
  const recompute = (price: string, support: SupportTier | "") => setFirstYearValue(String(firstYearValueFor(priceOf(price), support || null) ?? ""));

  function changeBuildTier(tier: BuildTier) {
    const price = String(BUILD_TIER_INFO[tier].price ?? "");
    setBuildTier(tier);
    setBuildPrice(price);
    recompute(price, supportTier);
  }
  function changeSupportTier(tier: SupportTier) {
    setSupportTier(tier);
    setSupportPriceLabel(SUPPORT_TIER_INFO[tier].priceLabel);
    recompute(buildPrice, tier);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    const form = new FormData(e.currentTarget);
    const body = {
      companyName: String(form.get("companyName") ?? ""),
      proposalDate: String(form.get("proposalDate") ?? ""),
      status: String(form.get("status") ?? ""),
      constraintsText: String(form.get("constraintsText") ?? ""),
      recommendationText: String(form.get("recommendationText") ?? ""),
      scopeOfWorkText: String(form.get("scopeOfWorkText") ?? ""),
      includedText: String(form.get("includedText") ?? ""),
      excludedText: String(form.get("excludedText") ?? ""),
      timelineText: String(form.get("timelineText") ?? ""),
      ...(buildTier ? { buildTier } : {}),
      ...(supportTier ? { supportTier } : {}),
      clientName: String(form.get("clientName") ?? ""),
      clientEmail: String(form.get("clientEmail") ?? ""),
      paymentLink: String(form.get("paymentLink") ?? ""),
      callNotesText: String(form.get("callNotesText") ?? ""),
      buildPrice: String(form.get("buildPrice") ?? ""),
      paymentTerms: terms,
      ...(terms === "deposit_payments" ? { depositPercent: percent, paymentCount: count } : {}),
      monthlyPaymentLink: String(form.get("monthlyPaymentLink") ?? ""),
      validUntil: String(form.get("validUntil") ?? ""),
      platforms,
      supportPriceLabel: String(form.get("supportPriceLabel") ?? ""),
      firstYearValue: String(form.get("firstYearValue") ?? ""),
      investmentNotes: String(form.get("investmentNotes") ?? ""),
      verusResponsibilitiesText: String(form.get("verusResponsibilitiesText") ?? ""),
      clientResponsibilitiesText: String(form.get("clientResponsibilitiesText") ?? ""),
      nextStepsText: String(form.get("nextStepsText") ?? ""),
    };

    try {
      const res = await fetch(`/api/proposals/${proposal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(payload.error ?? "Something went wrong — try again.");
        setSubmitting(false);
        return;
      }
      router.push(`/proposals/${proposal.id}`);
      router.refresh();
    } catch {
      setError("Something went wrong — check your connection and try again.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField label="Organization" htmlFor="org_display">
            <Input id="org_display" value={orgName} disabled />
          </FormField>
          <FormField label="Company name on proposal" htmlFor="companyName">
            <Input id="companyName" name="companyName" required defaultValue={proposal.company_name} />
          </FormField>
          <FormField label="Proposal date" htmlFor="proposalDate">
            <Input id="proposalDate" name="proposalDate" type="date" required defaultValue={proposal.proposal_date} />
          </FormField>
          <FormField label="Valid until" htmlFor="validUntil" hint="Leave empty for 30 days after it is sent.">
            <Input id="validUntil" name="validUntil" type="date" defaultValue={proposal.valid_until ?? ""} />
          </FormField>
          <FormField label="Status" htmlFor="status">
            <Select id="status" name="status" required defaultValue={proposal.status}>
              {PROPOSAL_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Client name" htmlFor="clientName">
            <Input id="clientName" name="clientName" defaultValue={proposal.client_name ?? ""} />
          </FormField>
          <FormField label="Client email (reminders and confirmation)" htmlFor="clientEmail">
            <Input id="clientEmail" name="clientEmail" type="email" defaultValue={proposal.client_email ?? ""} />
          </FormField>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Build Size and Support</p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField label="Build size" htmlFor="buildTier">
            <Select id="buildTier" value={buildTier} required onChange={(e) => changeBuildTier(e.target.value as BuildTier)}>
              {buildTier ? null : <option value="">Choose one</option>}
              {(Object.keys(BUILD_TIER_INFO) as BuildTier[]).map((t) => (
                <option key={t} value={t}>
                  {BUILD_TIER_INFO[t].label} ({BUILD_TIER_INFO[t].priceLabel})
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Monthly support tier" htmlFor="supportTier">
            <Select id="supportTier" value={supportTier} required onChange={(e) => changeSupportTier(e.target.value as SupportTier)}>
              {supportTier ? null : <option value="">Choose one</option>}
              {(Object.keys(SUPPORT_TIER_INFO) as SupportTier[]).map((t) => (
                <option key={t} value={t}>
                  {SUPPORT_TIER_INFO[t].label} ({SUPPORT_TIER_INFO[t].priceLabel})
                </option>
              ))}
            </Select>
          </FormField>
        </div>
        <p className="text-[14px] text-[var(--muted)]">Changing either one updates the prices below. When you save, the recommendation, scope, included list, timeline and notes are rewritten to match, except any you have edited.</p>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Where Things Stand</p>
        <FormField label="Constraints (in plain language)" htmlFor="constraintsText">
          <Textarea id="constraintsText" name="constraintsText" rows={8} defaultValue={proposal.constraints_text ?? ""} />
        </FormField>
        <FormField label="From our call (the client reads this; clear it to leave it out)" htmlFor="callNotesText">
          <Textarea id="callNotesText" name="callNotesText" rows={5} defaultValue={proposal.call_notes_text ?? ""} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">What We Recommend</p>
        <FormField label="Recommendation" htmlFor="recommendationText">
          <Textarea id="recommendationText" name="recommendationText" rows={6} defaultValue={proposal.recommendation_text ?? ""} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Scope of Work</p>
        <FormField label="Phases and deliverables" htmlFor="scopeOfWorkText">
          <Textarea id="scopeOfWorkText" name="scopeOfWorkText" rows={12} defaultValue={proposal.scope_of_work_text ?? ""} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">What&apos;s Included</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Included" htmlFor="includedText">
            <Textarea id="includedText" name="includedText" rows={8} defaultValue={proposal.included_text ?? ""} />
          </FormField>
          <FormField label="Can be added" htmlFor="excludedText" hint="Shown to the client as things that can be added. A line that says something is not done is left out.">
            <Textarea id="excludedText" name="excludedText" rows={8} defaultValue={proposal.excluded_text ?? ""} />
          </FormField>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Timeline</p>
        <FormField label="Kickoff to handover" htmlFor="timelineText">
          <Textarea id="timelineText" name="timelineText" rows={4} defaultValue={proposal.timeline_text ?? ""} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Investment</p>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField label="Build price" htmlFor="buildPrice">
            <Input id="buildPrice" name="buildPrice" type="number" min={0} step="any" value={buildPrice} onChange={(e) => { setBuildPrice(e.target.value); recompute(e.target.value, supportTier); }} />
          </FormField>
          <FormField label="Payment plan" htmlFor="paymentTerms" hint={planLocked ? "Set when the proposal was sent. To change it, set the status back to Draft and save first." : undefined}>
            <Select id="paymentTerms" name="paymentTerms" required disabled={planLocked} value={terms} onChange={(e) => setTerms(e.target.value as PaymentTerms)}>
              {PAYMENT_TERMS.map((t) => (
                <option key={t} value={t}>
                  {PAYMENT_TERMS_LABELS[t]}
                </option>
              ))}
            </Select>
          </FormField>
          {terms === "deposit_payments" ? (
            <>
              <FormField label="Deposit (percent)" htmlFor="depositPercent">
                <Input id="depositPercent" type="number" min={PERCENT_RANGE.min} max={PERCENT_RANGE.max} step={1} required disabled={planLocked} value={percent} onChange={(e) => setPercent(e.target.value)} />
              </FormField>
              <FormField label="Number of monthly payments" htmlFor="paymentCount">
                <Input id="paymentCount" type="number" min={COUNT_RANGE.min} max={COUNT_RANGE.max} step={1} required disabled={planLocked} value={count} onChange={(e) => setCount(e.target.value)} />
              </FormField>
            </>
          ) : null}
          <FormField label="Support subscription price label" htmlFor="supportPriceLabel">
            <Input id="supportPriceLabel" name="supportPriceLabel" value={supportPriceLabel} onChange={(e) => setSupportPriceLabel(e.target.value)} />
          </FormField>
          <FormField label="Combined first-year value" htmlFor="firstYearValue">
            <Input id="firstYearValue" name="firstYearValue" type="number" min={0} step="any" value={firstYearValue} onChange={(e) => setFirstYearValue(e.target.value)} />
          </FormField>
        </div>
        {lines.length ? (
          <ul className="flex flex-col gap-1 text-[14px] text-[var(--muted)]">
            {lines.map((l) => (
              <li key={l.number}>
                <span className="font-semibold text-[var(--text)]">{formatMoney(l.amount)}</span> {l.label.toLowerCase()}, due {dueWords(terms, l.number).toLowerCase()}
              </li>
            ))}
          </ul>
        ) : null}
        <FormField label="Payment link for the first payment (optional)" htmlFor="paymentLink">
          <Input id="paymentLink" name="paymentLink" type="url" inputMode="url" placeholder="https://" defaultValue={proposal.payment_link ?? ""} />
        </FormField>
        <FormField label="Payment link for monthly payments (optional)" htmlFor="monthlyPaymentLink" hint="Used in the payment reminders. Without it, the reminder says VERUS will send the payment details.">
          <Input id="monthlyPaymentLink" name="monthlyPaymentLink" type="url" inputMode="url" placeholder="https://" defaultValue={proposal.monthly_payment_link ?? ""} />
        </FormField>
        <p className="text-[14px] text-[var(--muted)]">Make the link in Stripe and paste it here. The client gets a payment button after they accept. COMPASS never creates or changes anything in Stripe.</p>
        <FormField label="Investment notes" htmlFor="investmentNotes">
          <Textarea id="investmentNotes" name="investmentNotes" rows={4} defaultValue={proposal.investment_notes ?? ""} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-3">
          <legend className="section-label mb-3">Work We&apos;ve Built</legend>
          <p className="text-[14px] text-[var(--muted)]">Up to {MAX_PLATFORMS} platforms to show, in the order you tick them. Untick all to leave the section out.</p>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {PLATFORM_CHOICES.map((c) => (
              <label key={c.slug} className="flex min-h-10 cursor-pointer items-center gap-2 text-[14px] text-[var(--text)]">
                <input type="checkbox" checked={platforms.includes(c.slug)} disabled={!platforms.includes(c.slug) && platforms.length >= MAX_PLATFORMS} onChange={(e) => setPlatforms(e.target.checked ? [...platforms, c.slug] : platforms.filter((s) => s !== c.slug))} className="h-4 w-4 accent-[var(--mark)]" />
                {c.name}
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Responsibilities</p>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="VERUS is responsible for" htmlFor="verusResponsibilitiesText">
            <Textarea id="verusResponsibilitiesText" name="verusResponsibilitiesText" rows={6} defaultValue={proposal.verus_responsibilities_text ?? ""} />
          </FormField>
          <FormField label="Client is responsible for" htmlFor="clientResponsibilitiesText">
            <Textarea id="clientResponsibilitiesText" name="clientResponsibilitiesText" rows={6} defaultValue={proposal.client_responsibilities_text ?? ""} />
          </FormField>
        </div>
      </Card>

      <Card className="flex flex-col gap-4">
        <p className="section-label">Next Steps</p>
        <FormField label="What happens after signing" htmlFor="nextStepsText">
          <Textarea id="nextStepsText" name="nextStepsText" rows={4} defaultValue={proposal.next_steps_text ?? ""} />
        </FormField>
      </Card>

      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}

      <div className="flex items-center gap-3">
        <Button type="submit" variant="primary" loading={submitting}>
          Save changes
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
