// Pure. The money on a proposal, from the one tier config. Shared by the edit form and the server.
import { SUPPORT_TIER_INFO, type SupportTier } from "@/modules/assessments/buildTiers";
import type { PaymentTerms } from "./types";

export function computePaymentSplit(buildPrice: number | null, terms: PaymentTerms): { deposit: number | null; balance: number | null } {
  if (buildPrice === null) return { deposit: null, balance: null };
  if (terms === "paid_in_full") return { deposit: buildPrice, balance: null };
  const half = Math.round((buildPrice / 2) * 100) / 100;
  return { deposit: half, balance: buildPrice - half };
}

/** Build price plus the nine months of support billed after the included period. */
export function firstYearValueFor(buildPrice: number | null, supportTier: SupportTier | null): number | null {
  const monthly = supportTier ? SUPPORT_TIER_INFO[supportTier].price : null;
  return buildPrice !== null && monthly !== null ? buildPrice + monthly * 9 : null;
}
