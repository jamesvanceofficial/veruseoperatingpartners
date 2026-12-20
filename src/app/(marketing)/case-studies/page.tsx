import Link from "next/link";
import { Band, BandHeading, BookACall, PageHero, SixLinesBand } from "@/modules/marketing/blocks";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { hasVideo } from "@/modules/marketing/home/PlatformShot";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { Photo } from "@/modules/marketing/Photo";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Case Studies: RBL Safety and Radiant Moments | VERUS",
  description: "Six platforms VERUS built, live right now. For each one: the problem, what we built, what we run and staff, and the real thing working.",
  path: "/case-studies",
});

export default function CaseStudiesPage() {
  return (
    <div className="flex flex-col">
      <PageHero
        title="Six platforms, and the problem behind each."
        lead="What was going wrong, what we built, what we run and staff, and the real system working."
        visual={<Photo name="planning-wall" priority />}
        secondary={{ href: "#studies", label: "See all six" }}
      />

      <Band tone="light" id="studies">
        <BandHeading title="Pick the one closest to your problem." />
        <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {CASE_STUDIES.map((cs) => {
            const platform = PLATFORMS.find((p) => p.slug === cs.slug)!;
            return (
              <li key={cs.slug} id={cs.slug}>
                <Link href={cs.path} className="link-card flex h-full flex-col overflow-hidden rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={hasVideo(cs.slug) ? `/videos/platforms/${cs.slug}.jpg` : platform.image}
                    alt={platform.alt}
                    loading="lazy"
                    decoding="async"
                    className="aspect-[16/10] w-full bg-[#08090b] object-cover object-left-top"
                  />
                  <span className="flex flex-1 flex-col gap-3 p-6 sm:p-7">
                    <h3 className="text-[27px] leading-[1.08] text-[var(--cream)]">{cs.client}</h3>
                    <span className="text-[16px] leading-relaxed text-[var(--muted)]">{cs.summary}</span>
                    <span className="mt-auto pt-2 text-[15px] font-semibold text-[var(--cream)]">
                      Read the case study{" "}
                      <span className="link-arrow" aria-hidden="true">
                        &rarr;
                      </span>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
        <BookACall />
      </Band>

      <SixLinesBand tone="dark" title="The same six lines, in your company." />

      <CtaBand heading="Yours would start with one call." line="Tell us what's breaking. We'll tell you what we'd build first." />
    </div>
  );
}
