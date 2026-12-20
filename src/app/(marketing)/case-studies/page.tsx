import { Band, BookACall, CheckList, PageHero, SixLinesBand } from "@/modules/marketing/blocks";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { PlatformShot } from "@/modules/marketing/home/PlatformShot";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { Photo } from "@/modules/marketing/Photo";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Case Studies: RBL Safety and Radiant Moments | VERUS",
  description: "What an operating partner did inside two owner-run companies: what was holding them back, what VERUS built, and what changed afterward.",
  path: "/case-studies",
});

/** The supplied copy, word for word, one sentence to a line so it reads as short points. */
function Sentences({ text }: { text: string }) {
  return text.split(/(?<=\.) (?=[A-Z])/).map((line) => (
    <p key={line} className="text-[17px] leading-relaxed text-[var(--muted)]">
      {line}
    </p>
  ));
}

export default function CaseStudiesPage() {
  return (
    <div className="flex flex-col">
      <PageHero
        title="Two companies, and what changed in each."
        lead="In both, the work ran through the owner. We built the systems and processes to fix it, and put people or advertising on top."
        visual={<Photo name="planning-wall" priority />}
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
            {shot ? <PlatformShot platform={shot} priority={i === 0} /> : null}
            <div className="flex flex-col">
              {[
                { title: "What held it back", body: <Sentences text={cs.situation} /> },
                { title: "What we built", body: <CheckList items={cs.whatWasBuilt} /> },
                { title: "What changed", body: <Sentences text={cs.whatChanged} /> },
              ].map((part) => (
                <div key={part.title} className="grid grid-cols-1 gap-x-8 gap-y-3 border-t border-[var(--hairline-strong)] py-6 lg:grid-cols-[17rem_1fr]">
                  <h3 className="text-[24px] leading-tight">{part.title}</h3>
                  <div className="flex max-w-[92ch] flex-col gap-2.5">{part.body}</div>
                </div>
              ))}
            </div>
            <BookACall />
          </Band>
        );
      })}

      <SixLinesBand title="The same six lines, in your company." />

      <CtaBand heading="Yours would start with one call." line="Tell us what's breaking. We'll tell you what we'd build first." />
    </div>
  );
}
