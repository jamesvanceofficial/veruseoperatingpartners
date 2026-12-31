import { LinkButton } from "@/shared/ui/LinkButton";
import { Band, BookACall, CheckList, FormBand, PageHero, Points, Split } from "./blocks";
import { CASE_STUDIES, type CaseShot, type CaseStudy } from "./caseStudies";
import { BrowserShot } from "./home/BrowserShot";
import { hasPicture, PlatformShot } from "./home/PlatformShot";
import { PLATFORMS } from "./home/platforms";

/** The one layout behind every case study: the four parts in order, then the lead form. */
export function CaseStudyView({ study }: { study: CaseStudy }) {
  const platform = PLATFORMS.find((p) => p.slug === study.slug)!;
  return (
    <div className="flex flex-col">
      <PageHero
        crumb={{ href: "/case-studies", label: "Case studies" }}
        title={study.h1}
        lead={study.lead}
        visual={study.shots.hero ? <Shot shot={study.shots.hero} priority /> : undefined}
        secondary={hasPicture(platform) ? { href: "#see-it-working", label: "See it working" } : { href: "#lead-form", label: "Tell us what's breaking" }}
      />

      <Split tone="light" photo={study.shots.problem ? undefined : study.photos.problem} visual={study.shots.problem ? <Shot shot={study.shots.problem} /> : undefined} title="The problem">
        <Points items={study.problem} />
      </Split>

      <Split photo={study.shots.built ? undefined : study.photos.built} visual={study.shots.built ? <Shot shot={study.shots.built} /> : undefined} title="What we built" lead={study.builtIntro} flip cta>
        <CheckList items={study.built} />
      </Split>

      <Split tone="raised" photo={study.shots.run ? undefined : study.photos.run} visual={study.shots.run ? <Shot shot={study.shots.run} /> : undefined} title={study.staffed ? "What we run and staff" : "How it runs day to day"}>
        <Points items={study.run} />
      </Split>

      {hasPicture(platform) ? (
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
      ) : null}

      <FormBand
        title="Yours would start with one call."
        line="Tell us what's breaking. We'll tell you what we'd build first."
        linksTitle="The other five"
        links={CASE_STUDIES.filter((c) => c.slug !== study.slug).map((c) => ({ href: c.path, label: c.client }))}
      />
    </div>
  );
}

/** A real screen from the platform, at its own shape: never cropped by the layout. */
function Shot({ shot, priority }: { shot: CaseShot; priority?: boolean }) {
  return <BrowserShot src={shot.file} alt={shot.alt} label={shot.label} width={shot.width} height={shot.height} priority={priority} />;
}
