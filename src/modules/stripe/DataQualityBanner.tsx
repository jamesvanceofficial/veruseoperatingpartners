import Link from "next/link";
import { formatCurrency } from "@/shared/format";
import type { DataQualityIssues } from "./data";

/**
 * The drift check: renders only when there's something wrong, never an
 * empty "all clear" panel competing for attention on a normal day (same
 * convention as the dashboard's past-due line). Active Clients with no Stripe
 * subscription are their own rows in the dashboard's Attention list (Stage 59).
 */
export function DataQualityBanner({ issues }: { issues: DataQualityIssues }) {
  const { unmatchedSubscriptions, suspectedDuplicates } = issues;
  if (unmatchedSubscriptions.length === 0 && suspectedDuplicates.length === 0) return null;

  return (
    <div role="alert" className="glass-panel flex flex-col gap-2.5 border border-[color-mix(in_srgb,var(--yellow)_55%,transparent)] px-4 py-3">
      <p className="text-[14px] font-semibold text-[var(--yellow)]">Data quality: COMPASS and Stripe don&apos;t agree</p>

      {unmatchedSubscriptions.length > 0 ? (
        <div className="text-[14px] text-[var(--text)]">
          {unmatchedSubscriptions.length === 1 ? "1 Stripe subscription has" : `${unmatchedSubscriptions.length} Stripe subscriptions have`} no linked business (
          {formatCurrency(unmatchedSubscriptions.reduce((s, u) => s + u.mrr, 0))}/mo; Finance counts them, but on no business page until they are linked
          ):{" "}
          {unmatchedSubscriptions.map((u, i) => (
            <span key={u.id}>
              {i > 0 ? "; " : ""}
              {u.label}
            </span>
          ))}
          .{" "}
          <Link href="/subscriptions/stripe" className="text-[var(--accent-text)] hover:underline">
            Link them →
          </Link>
        </div>
      ) : null}

      {suspectedDuplicates.length > 0 ? (
        <div className="text-[14px] text-[var(--text)]">
          {suspectedDuplicates.length === 1 ? "1 COMPASS service line item looks" : `${suspectedDuplicates.length} COMPASS service line items look`} like a duplicate of a
          service already billed in Stripe for the same business. Finance counts only the Stripe one:{" "}
          {suspectedDuplicates.map((d, i) => (
            <span key={d.lineItemId}>
              {i > 0 ? "; " : ""}
              <Link href={`/subscriptions/${d.subscriptionId}`} className="text-[var(--accent-text)] hover:underline">
                {d.orgName}: &ldquo;{d.lineItemDescription}&rdquo; ({formatCurrency(d.lineItemMrr)}/mo)
              </Link>{" "}
              vs. Stripe &ldquo;{d.stripeProductName}&rdquo;
            </span>
          ))}
          . End the COMPASS line item if Stripe is billing it.
        </div>
      ) : null}

      <p className="text-[12.5px] text-[var(--muted)]">
        The demo business and Verus Trading Bot subscribers (individuals, not client businesses) are excluded from this check.
      </p>
    </div>
  );
}
