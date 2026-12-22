import { LinkButton } from "@/shared/ui/LinkButton";
import { Band, BookACall, CheckList, FormBand, PageHero, Points, Split } from "./blocks";
import { CASE_STUDIES, type CaseStudy } from "./caseStudies";
import { PlatformShot } from "./home/PlatformShot";
import { PLATFORMS } from "./home/platforms";
import { Photo } from "./Photo";

/** The one layout behind every case study: the four parts in order, then the lead form. */
export function CaseStudyView({ study }: { study: CaseStudy }) {
  const platform = PLATFORMS.find((p) => p.slug === study.slug)!;
  return (
    <div className="flex flex-col">
      <PageHero
        crumb={{ href: "/case-studies", label: "Case studies" }}
        title={study.h1}
        lead={study.lead}
        visual={study.photos.hero ? <Photo name={study.photos.hero} priority /> : undefined}
        secondary={{ href: "#see-it-working", label: "See it working" }}
      />

      <Split tone="light" photo={study.photos.problem} title="The problem">
        <Points items={study.problem} />
      </Split>

      <Split photo={study.photos.built} title="What we built" lead={study.builtIntro} flip cta>
        <CheckList items={study.built} />
      </Split>

      <Split tone="raised" photo={study.photos.run} title={study.staffed ? "What we run and staff" : "How it runs day to day"}>
        <Points items={study.run} />
      </Split>

      <Band id="see-it-working">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
          <h2 className="text-[34px] leading-[1.05] sm:text-[52px]">See it working</h2>
          <span className="inline-flex items-center rounded-full bg-[var(--accent)] px-3 py-1 text-[13px] font-semibold text-[#08090b]">{platform.status}</span>
        </div>
        <PlatformShot platform={platform} />
        <div className="flex flex-wrap gap-3">
          <BookACall />
          {study.liveUrl ? (
            <LinkButton href={study.liveUrl} target="_blank" variant="secondary" className="btn-lg">
              See it live
              <span className="sr-only"> (opens {study.client} in a new tab)</span>
              <span aria-hidden="true">&#8599;</span>
            </LinkButton>
          ) : null}
        </div>
      </Band>

      <FormBand
        title="Yours would start with one call."
        line="Tell us what's breaking. We'll tell you what we'd build first."
        linksTitle="The other five"
        links={CASE_STUDIES.filter((c) => c.slug !== study.slug).map((c) => ({ href: c.path, label: c.client }))}
      />
    </div>
  );
}
