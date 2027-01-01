import { BrowserShot } from "./BrowserShot";
import { PlatformVideo } from "./PlatformVideo";
import type { Platform } from "./platforms";

/** Platforms with a masked recording in public/videos/platforms/<slug>.{mp4,webm,jpg}. Anything not listed shows its still. */
const VIDEO_SLUGS = new Set(["w2d-leadflow", "etrax", "verus-trading-bot", "radiant-moments"]);

export const hasVideo = (slug: string) => VIDEO_SLUGS.has(slug);

/** False for a platform waiting for a clean capture. */
export const hasPicture = (p: Platform) => hasVideo(p.slug) || p.image !== null;

/** The one way to show a platform: its recording if there is one, otherwise its screenshot, otherwise nothing at all (never an empty frame). */
export function PlatformShot({ platform: p, priority }: { platform: Platform; priority?: boolean }) {
  const label = `${p.name}, live`;
  return hasVideo(p.slug) ? (
    <PlatformVideo base={`/videos/platforms/${p.slug}`} alt={p.alt} label={label} />
  ) : p.image ? (
    <BrowserShot src={p.image} alt={p.alt} label={label} width={1568} height={590} priority={priority} />
  ) : null;
}
