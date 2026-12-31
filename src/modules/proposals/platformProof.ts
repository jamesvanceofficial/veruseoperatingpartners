// The platforms a proposal can show under "Work we've built" (Stage 60). Real
// material only: the case study's own masked cut of the platform's screen and
// the study's own line. Nothing is written here.
import { CASE_STUDIES, type CaseShot } from "@/modules/marketing/caseStudies";
import { PLATFORMS } from "@/modules/marketing/home/platforms";

export const MAX_PLATFORMS = 3;
/** Only the ones with a screen to show: ticking one that would print nothing helps nobody. */
export const PLATFORM_CHOICES = PLATFORMS.filter((p) => CASE_STUDIES.find((c) => c.slug === p.slug)?.shots.hero).map((p) => ({ slug: p.slug, name: p.name }));
export const isPlatform = (slug: unknown): slug is string => PLATFORMS.some((p) => p.slug === slug);

export type PlatformProof = { slug: string; name: string; line: string; shot: CaseShot };

/** In the order chosen. One that no longer exists, or has no screen to show, is left out. */
export function platformProof(slugs: string[]): PlatformProof[] {
  return slugs.flatMap((slug) => {
    const platform = PLATFORMS.find((p) => p.slug === slug);
    const study = CASE_STUDIES.find((c) => c.slug === slug);
    return platform && study?.shots.hero ? [{ slug, name: platform.name, line: study.lead, shot: study.shots.hero }] : [];
  });
}
