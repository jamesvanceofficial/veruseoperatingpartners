import { BrowserShot } from "./BrowserShot";
import { PlatformVideo } from "./PlatformVideo";
import type { Platform } from "./platforms";

/** Platforms with a masked recording in public/videos/platforms/<slug>.{mp4,webm,jpg}. Anything not listed shows its still. */
const VIDEO_SLUGS = new Set(["w2d-leadflow", "verus-trading-bot", "radiant-moments"]);

export const hasVideo = (slug: string) => VIDEO_SLUGS.has(slug);

/** The one way to show a platform: its recording if there is one, otherwise its screenshot. */
export function PlatformShot({ platform: p, priority }: { platform: Platform; priority?: boolean }) {
  const label = `${p.name}, live`;
  return hasVideo(p.slug) ? (
    <PlatformVideo base={`/videos/platforms/${p.slug}`} alt={p.alt} label={label} />
  ) : (
    <BrowserShot src={p.image} alt={p.alt} label={label} width={1568} height={590} priority={priority} />
  );
}
