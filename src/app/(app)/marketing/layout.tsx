import type { Metadata } from "next";
import { requireMarketing } from "@/modules/marketingOps/load";

export const metadata: Metadata = { title: "Marketing | COMPASS", robots: { index: false } };

/** Stage 54 — the Marketing section: VERUS staff only. */
export default async function MarketingSectionLayout({ children }: { children: React.ReactNode }) {
  await requireMarketing();
  return children;
}
