import { cn } from "@/shared/ui/cn";
import { Band, BandHeading, BookACall, CheckList, FaqBand, LinkCard, MethodSteps, PageHero, PlatformBand, Split, StepList, Tags } from "./blocks";
import { CtaBand, MidCta } from "./home/CtaBand";
import { hasVideo } from "./home/PlatformShot";
import { PLATFORMS } from "./home/platforms";
import { FREE_ASSESSMENT_LABEL, FREE_SCAN_HREF } from "./links";
import { SystemInMotion } from "./motion/SystemInMotion";
import { Photo } from "./Photo";
import { PAGE_PHOTOS } from "./photos";
import { ServiceJsonLd } from "./seo";
import type { ServicePage } from "./servicePages";

/** The one layout behind every AI and service page. `extra` slots in after the Find/Build/Run band (the virtual-assistant rules). */
export function ServicePageView({ page, hub, extra }: { page: ServicePage; hub: { href: string; label: string }; extra?: React.ReactNode }) {
  const platform = page.proof ? PLATFORMS.find((p) => p.slug === page.proof!.platformSlug) : undefined;
  if (page.proof && !platform) throw new Error(`servicePages.ts: ${page.path} cites unknown platform "${page.proof.platformSlug}"`);
  const photos = PAGE_PHOTOS[page.path];
  const proof = page.proof && platform ? <PlatformBand platform={platform} title={page.proof.title} note={page.proof.note} /> : null;
  // A recording goes straight under the hero; a still waits until after the method.
  const proofFirst = Boolean(platform && hasVideo(platform.slug));

  return (
    <div className="flex flex-col">
      <ServiceJsonLd name={page.name} serviceType={page.serviceType} description={page.metaDescription} path={page.path} />

      <PageHero form crumb={hub} title={page.h1} lead={page.lead} secondary={page.steps ? { href: FREE_SCAN_HREF, label: FREE_ASSESSMENT_LABEL } : { href: "#how-we-build", label: "See how we do it" }} />

      {proofFirst ? proof : null}

      <Band className="lg:grid lg:grid-cols-[1fr_1.15fr] lg:items-center lg:gap-16">
        <div className="flex flex-col gap-8">
          <BandHeading title={page.plain.title} className="sm:text-[46px]" />
          <CheckList items={page.plain.points} />
          <BookACall />
        </div>
        <div className="min-w-0">
          <SystemInMotion scenario={page.scenario} />
        </div>
      </Band>

      <Split tone="light" photo={photos.problem} title={page.problem.title} items={page.problem.items} />

      <MidCta />

      {page.steps ? (
        <Band className="lg:grid lg:grid-cols-[1fr_1.25fr] lg:items-start lg:gap-16">
          <div className="flex flex-col gap-8">
            <BandHeading title={page.steps.title} className="sm:text-[46px]" />
            {photos.steps ? <Photo name={photos.steps} /> : null}
            <BookACall />
          </div>
          <StepList items={page.steps.items} />
        </Band>
      ) : null}

      <Band tone="raised" id="how-we-build">
        <BandHeading title={page.build.title} />
        <MethodSteps build={page.build.build} fix={page.build.find} run={page.build.run} />
        <BookACall />
      </Band>

      {extra}

      <Split photo={photos.connects} title={page.connects.title} lead={page.connects.intro} flip cta>
        <Tags items={page.connects.items} />
      </Split>

      {proofFirst ? null : proof}

      <FaqBand items={page.faq} photo={photos.faq} />

      <Band>
        <BandHeading title="Works alongside" />
        <div className={cn("grid grid-cols-1 gap-5", page.related.length === 3 ? "lg:grid-cols-3" : "sm:grid-cols-2")}>
          {page.related.map((r) => (
            <LinkCard key={r.href} href={r.href} title={r.label} body={r.short} />
          ))}
        </div>
      </Band>

      <CtaBand heading={page.cta.heading} line={page.cta.line} scan={Boolean(page.steps)} />
    </div>
  );
}
