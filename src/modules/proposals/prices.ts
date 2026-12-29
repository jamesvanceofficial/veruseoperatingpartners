// Pure. The money on a proposal, from the one tier config. Shared by the edit form and the server.
import { SUPPORT_TIER_INFO, type SupportTier } from "@/modules/assessments/buildTiers";
import { PLAN_DEFAULTS, planLines, type Plan } from "./paymentPlan";
import type { PaymentTerms } from "./types";

/** What is due first, and everything after it together. */
export function computePaymentSplit(buildPrice: number | null, terms: PaymentTerms, plan: Pick<Plan, "percent" | "count"> = PLAN_DEFAULTS): { deposit: number | null; balance: number | null } {
  if (buildPrice === null) return { deposit: null, balance: null };
  if (terms === "paid_in_full") return { deposit: buildPrice, balance: null };
  const deposit = planLines(buildPrice, { ...plan, terms })[0]?.amount ?? 0;
  return { deposit, balance: Math.round((buildPrice - deposit) * 100) / 100 };
}

/** Build price plus the nine months of support billed after the included period. */
export function firstYearValueFor(buildPrice: number | null, supportTier: SupportTier | null): number | null {
  const monthly = supportTier ? SUPPORT_TIER_INFO[supportTier].price : null;
  return buildPrice !== null && monthly !== null ? buildPrice + monthly * 9 : null;
}
