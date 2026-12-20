import { Band, BandHeading, CheckList, PageHero, SixLinesBand } from "@/modules/marketing/blocks";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { BrowserShot } from "@/modules/marketing/home/BrowserShot";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Case Studies: RBL Safety and Radiant Moments | VERUS",
  description: "What an operating partner did inside two owner-run companies: what was holding them back, what VERUS built, and what changed afterward.",
  path: "/case-studies",
});

export default function CaseStudiesPage() {
  return (
    <div className="flex flex-col">
      <PageHero
        title="Two companies, and what changed in each."
        lead="In both, the work ran through the owner. We found what was holding the company back, built the systems and processes to fix it, and put people or advertising on top."
        secondary={{ href: "/#built", label: "See all six platforms" }}
      />

      {CASE_STUDIES.map((cs, i) => {
        const shot = PLATFORMS.find((p) => p.slug === cs.slug);
        return (
          <Band key={cs.slug} id={cs.slug} tone={i % 2 === 0 ? "light" : "dark"}>
            <div className="flex flex-col gap-4">
              <h2 className="text-[40px] leading-none sm:text-[64px]">{cs.client}</h2>
              <p className="text-[17px] text-[var(--muted)]">
                {cs.location.toLowerCase().includes(cs.industry.toLowerCase()) ? cs.location : `${cs.industry}, ${cs.location}`}
              </p>
            </div>
            {shot ? <BrowserShot src={shot.image} alt={shot.alt} label={`${shot.name}, live`} width={1568} height={590} priority={i === 0} /> : null}
            <div className="grid grid-cols-1 gap-10 lg:grid-cols-3 lg:gap-8">
              <div className="flex flex-col gap-3 border-t border-[var(--hairline-strong)] pt-6">
                <h3 className="text-[24px] leading-tight">What held it back</h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted)]">{cs.situation}</p>
              </div>
              <div className="flex flex-col gap-3 border-t border-[var(--hairline-strong)] pt-6">
                <h3 className="text-[24px] leading-tight">What we built</h3>
                <CheckList items={cs.whatWasBuilt} />
              </div>
              <div className="flex flex-col gap-3 border-t border-[var(--hairline-strong)] pt-6">
                <h3 className="text-[24px] leading-tight">What changed</h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted)]">{cs.whatChanged}</p>
              </div>
            </div>
          </Band>
        );
      })}

      <SixLinesBand title="The same six lines, in your company." />

      <CtaBand heading="Yours would start with one call." line="Tell us what's breaking. We'll tell you what we'd build first." />
    </div>
  );
}
