import { cn } from "@/shared/ui/cn";
import { Band, BandHeading, Columns, FaqBand, LinkCard, MethodSteps, PageHero, PlatformDetail, StepList, Tags } from "./blocks";
import { CtaBand } from "./home/CtaBand";
import { PLATFORMS } from "./home/platforms";
import { FREE_SCAN_HREF } from "./links";
import { SystemInMotion } from "./motion/SystemInMotion";
import { ServiceJsonLd } from "./seo";
import type { ServicePage } from "./servicePages";

/** The one layout behind every AI and service page. `extra` slots in after the Find/Build/Run band (the virtual-assistant rules). */
export function ServicePageView({ page, hub, extra }: { page: ServicePage; hub: { href: string; label: string }; extra?: React.ReactNode }) {
  const platform = page.proof ? PLATFORMS.find((p) => p.slug === page.proof!.platformSlug) : undefined;
  if (page.proof && !platform) throw new Error(`servicePages.ts: ${page.path} cites unknown platform "${page.proof.platformSlug}"`);

  return (
    <div className="flex flex-col">
      <ServiceJsonLd name={page.name} serviceType={page.serviceType} description={page.metaDescription} path={page.path} />

      <PageHero crumb={hub} title={page.h1} lead={page.lead} secondary={page.steps ? { href: FREE_SCAN_HREF, label: "Take the free scan" } : { href: "#how-we-build", label: "See how we do it" }} visual={<SystemInMotion scenario={page.scenario} />} />

      <Band tone="light" className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-16">
        <BandHeading title={page.plain.title} />
        <div className="flex flex-col gap-5">
          {page.plain.body.map((p) => (
            <p key={p} className="max-w-[60ch] text-[18px] leading-relaxed sm:text-[20px]">
              {p}
            </p>
          ))}
        </div>
      </Band>

      <Band>
        <BandHeading title={page.problem.title} />
        <Columns items={page.problem.items} />
      </Band>

      {page.steps ? (
        <Band tone="light" className="lg:grid lg:grid-cols-[1fr_1.4fr] lg:items-start lg:gap-16">
          <BandHeading title={page.steps.title} />
          <StepList items={page.steps.items} />
        </Band>
      ) : null}

      <Band tone="raised" id="how-we-build">
        <BandHeading title={page.build.title} />
        <MethodSteps find={page.build.find} build={page.build.build} run={page.build.run} />
      </Band>

      {extra}

      <Band className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-16">
        <BandHeading title={page.connects.title} lead={page.connects.intro} />
        <Tags items={page.connects.items} />
      </Band>

      {page.proof && platform ? (
        <Band tone="raised">
          <BandHeading title={page.proof.title} lead={page.proof.note} />
          <PlatformDetail platform={platform} />
        </Band>
      ) : null}

      <FaqBand items={page.faq} />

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
