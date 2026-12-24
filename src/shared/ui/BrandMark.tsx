import { VerusWordmark } from "./VerusWordmark";

/** The compass rose and the VERUS name: the only mark there is (Stage 58). "cover" is for a document cover page. */
export function BrandMark({ size = "md", nameOnly }: { size?: "sm" | "md" | "lg" | "cover"; nameOnly?: boolean }) {
  // /scan and /start keep the name alone: their heroes already carry the compass.
  if (nameOnly) return <span className="text-[15px] font-semibold tracking-[0.18em] text-[var(--accent-text)]">VERUS</span>;
  return <VerusWordmark size={size} />;
}
