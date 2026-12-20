import Link from "next/link";
import { Band, BandHeading, CheckList, Columns, MethodSteps, PageHero, SixLinesBand } from "@/modules/marketing/blocks";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { DiagramHero } from "@/modules/marketing/DiagramHero";
import { BuildStackDiagram } from "@/modules/marketing/PageHeroIcons";
import { pageMetadata } from "@/modules/marketing/seo";
import { BUILD_TIER_INFO, BUILD_TIERS, STABILIZATION_PERIOD_DAYS, SUPPORT_SUBSCRIPTION_NAME } from "@/modules/assessments/buildTiers";

export const metadata = pageMetadata({
  title: "Build Packages: Biggest Bottleneck First | VERUS",
  description: "How your operating partner builds: the systems and processes that fix your biggest bottleneck, in a Foundation, Growth, Enterprise or Custom build.",
  path: "/builds",
});

const AFTER = [
  { title: "Built with your people", body: "The people who will use it help shape it, one step at a time, so nothing arrives as a surprise." },
  { title: "Yours to keep", body: "The systems, software and documentation we build for your company belong to your company." },
  { title: "Run after handover", body: `The first ${STABILIZATION_PERIOD_DAYS} days after handover are part of the build. Then it moves to a monthly plan, and we keep running it.` },
];

export default function BuildsPage() {
  return (
    <div className="flex flex-col">
      <PageHero
        title="We build the fix for your biggest bottleneck first."
        lead="Build it is the second step of working with your operating partner. By now we know what is holding the company back and where you want it to go. The size of the build follows from that."
        secondary={{ href: "#sizes", label: "See the build sizes" }}
        visual={
          <DiagramHero>
            <BuildStackDiagram className="h-full w-full" />
          </DiagramHero>
        }
      />

      <Band tone="light" id="sizes">
        <BandHeading title="Three sizes, and one made to measure." lead="These show the shape of each build. What goes into yours depends on the bottleneck we find and what you want built." />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          {BUILD_TIERS.filter((t) => t !== "custom").map((tier) => {
            const info = BUILD_TIER_INFO[tier];
            return (
              <article key={tier} className="flex flex-col gap-5 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-7 sm:p-8">
                <div className="flex flex-col gap-2">
                  <h3 className="text-[30px] leading-none">{info.label}</h3>
                  <p className="text-[16px] text-[var(--muted)]">{info.forCompanies}</p>
                </div>
                <p className="border-y border-[var(--hairline)] py-4 text-[16px] font-semibold">{info.timeline}</p>
                {/* The config's last line names the monthly plan with its price, so it is stated in words below instead. */}
                <CheckList items={info.included.filter((item) => !item.startsWith(SUPPORT_SUBSCRIPTION_NAME))} />
              </article>
            );
          })}
        </div>
        <p className="max-w-[62ch] text-[18px] leading-relaxed">
          <strong>{BUILD_TIER_INFO.custom.label}.</strong> For anything larger or more complex, we define the scope and the schedule with you.
        </p>
      </Band>

      <Band>
        <BandHeading title="Where the build fits" />
        <MethodSteps />
      </Band>

      <Band tone="raised">
        <BandHeading title="What you can count on" />
        <Columns items={AFTER} />
        <Link href="/systems-and-support" className="self-start py-2 text-[17px] font-semibold underline underline-offset-4">
          See what we run every month
        </Link>
      </Band>

      <SixLinesBand title="What a build can draw on." />

      <CtaBand heading="Find out what we'd build first." line="One call. You describe what's breaking, and we tell you where we'd start." />
    </div>
  );
}
