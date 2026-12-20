import { CompassRose } from "@/shared/ui/CompassRose";

/**
 * The compass behind every page hero: the one CompassRose asset at full
 * accent strength with a soft glow, turning slowly (off under reduced
 * motion). `.hero-scrim` darkens the ground under the text column so the
 * headline stays readable. The parent needs `relative overflow-hidden`.
 */
export function HeroCompass({ place = "center" }: { place?: "center" | "wide" | "mid" | "right" | "booking" }) {
  return (
    <>
      <div className="hero-compass" data-place={place} data-decor aria-hidden="true">
        <CompassRose className="compass-spin-slow h-full w-full" litOpacity={1} shadowOpacity={0.5} ringOpacity={0.75} />
      </div>
      <div className="hero-scrim" aria-hidden="true" />
    </>
  );
}
