import { Band, BandHeading, BookACall, MethodSteps, PageHero, PlatformDetail, SixLinesBand, Split } from "@/modules/marketing/blocks";
import { CtaBand, MidCta } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { Photo } from "@/modules/marketing/Photo";
import { pageMetadata, ServiceJsonLd } from "@/modules/marketing/seo";
import { STABILIZATION_PERIOD_DAYS, SUPPORT_TIER_INFO, SUPPORT_TIERS } from "@/modules/assessments/buildTiers";
import { redactPriceMentions } from "@/modules/assessments/pricingGate";

const DESCRIPTION =
  "VERUS writes down how your company works, builds it into your systems, and keeps the systems and processes running and current every month.";

export const metadata = pageMetadata({ title: "Systems and Processes, Run Every Month | VERUS", description: DESCRIPTION, path: "/systems-and-support" });

const HEADING_LABELS: Record<"keepingItRunning" | "keepingItCurrent" | "keepingItUsed" | "access", string> = {
  keepingItRunning: "Keeping it running",
  keepingItCurrent: "Keeping it current",
  keepingItUsed: "Keeping it used",
  access: "Access",
};

const WHAT_CHANGES = [
  { title: "Written from real work", body: "We document how the work happens today, with the people who do it, then fix the steps that cause trouble." },
  { title: "Built into the system", body: "The system walks people through the process, so following it is the easiest way to do the job." },
  { title: "Ready for the next hire", body: "A new person can follow the steps without asking you. When someone leaves, what they knew stays." },
];

/** Tier copy is shared with the client report, where it is written about "their system"; prices are always stripped here. */
const publicText = (text: string) => redactPriceMentions(text, false).replace("their system", "your system");

export default function SystemsAndSupportPage() {
  const rbl = PLATFORMS.find((p) => p.slug === "rbl-safety")!;
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="Systems and processes" serviceType="Business systems and processes, documented and operated" description={DESCRIPTION} path="/systems-and-support" />

      <PageHero
        title="Systems and processes that hold without you."
        lead="A system without a process gets ignored. A process without a system gets forgotten. We build both, and keep both running."
        secondary={{ href: "#every-month", label: "See the monthly plans" }}
        visual={<SystemInMotion scenario="processes" />}
      />

      <Split tone="light" photo="follow-the-steps" title="How the work gets done, out of your head." items={WHAT_CHANGES} cta />

      <Band>
        <BandHeading title="How we build them" />
        <MethodSteps
          build="We write the process with your people and build the system around it, starting with the step that costs you most."
          fix="We follow the work through the company and find where it waits on one person, usually you."
          run="We keep the systems running, the documents current and new staff trained, every month."
        />
      </Band>

      <Band tone="raised" id="every-month">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[1.3fr_1fr] lg:gap-16">
          <div className="flex flex-col gap-8">
            <BandHeading
              title="We stay on after handover."
              lead={`The first ${STABILIZATION_PERIOD_DAYS} days after handover are part of the build. Then a monthly plan, matched to your team and how much ongoing work you need.`}
            />
            <BookACall />
          </div>
          <Photo name="owner-leaving" />
        </div>
        <div className="flex flex-col gap-5">
          {SUPPORT_TIERS.filter((t) => t !== "custom").map((tier) => {
            const info = SUPPORT_TIER_INFO[tier];
            return (
              <article key={tier} className="flex flex-col gap-6 rounded-[20px] border border-[var(--hairline)] bg-[var(--ground)] p-6 sm:p-8">
                <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2">
                  <h3 className="text-[28px] leading-none text-[var(--accent)]">{info.label}</h3>
                  <p className="text-[16px] text-[var(--muted)]">
                    {info.includedSeats !== null ? `${info.includedSeats} seats` : "Unlimited seats"}, {info.includedHoursPerMonth} hours of work a month
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
                  {(Object.keys(info.scope) as (keyof typeof info.scope)[]).map((heading) => (
                    <div key={heading} className="flex flex-col gap-3">
                      <h4 className="text-[17px]">{HEADING_LABELS[heading]}</h4>
                      <ul className="flex flex-col gap-1.5">
                        {info.scope[heading].map((item) => (
                          <li key={publicText(item)} className="text-[15px] leading-relaxed text-[var(--muted)]">
                            {publicText(item)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
        <p className="text-[17px] text-[var(--muted)]">Larger or more complex operations are scoped individually.</p>
        <BookACall />
      </Band>

      <MidCta />

      <Band>
        <BandHeading title="One approved shift, one record." lead="At RBL Safety, the process for a shift and the system that runs it are the same thing." />
        <PlatformDetail platform={rbl} />
        <BookACall />
      </Band>

      <SixLinesBand title="Systems and processes are one line of six." />

      <CtaBand heading="What still depends on you?" line="One call. Tell us the question you answer most often." />
    </div>
  );
}
