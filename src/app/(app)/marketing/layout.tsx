import type { Metadata } from "next";
import { requireMarketing } from "@/modules/marketingOps/load";

export const metadata: Metadata = { title: "Marketing | COMPASS", robots: { index: false } };

/**
 * Stage 54 — the Marketing section: VERUS staff only, in the public site's
 * look. `.mkt` re-scopes the shared tokens inside this wrapper, so nothing
 * outside the section changes. The inline-size containment keeps a wide
 * table scrolling in its own box instead of stretching the app frame.
 */
export default async function MarketingSectionLayout({ children }: { children: React.ReactNode }) {
  await requireMarketing();
  return <div className="mkt flex min-w-0 flex-1 flex-col [contain:inline-size]">{children}</div>;
}
