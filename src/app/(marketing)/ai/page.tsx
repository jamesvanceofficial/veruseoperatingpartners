import { Band, BandHeading, BookACall, LinkCard, MethodSteps, PageHero, PlatformBand, PlatformDetail, SixLinesBand, Split } from "@/modules/marketing/blocks";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { pageMetadata, ServiceJsonLd } from "@/modules/marketing/seo";
import { AI_KIND_PAGES, AI_USE_CASE_PAGES } from "@/modules/marketing/servicePages";

const DESCRIPTION =
  "AI that answers, schedules, dispatches and handles the paperwork inside owner-run companies. Designed and built by VERUS, your operating partner, and improved every month.";

export const metadata = pageMetadata({ title: "AI That Does Real Work in Your Company | VERUS", description: DESCRIPTION, path: "/ai" });

const PRINCIPLES = [
  { title: "It works from your facts", body: "It reads your schedule, your customers and your rules. You decide what it does when the answer isn't there." },
  { title: "You set the limits", body: "It can run fully by itself, moving money, making calls and launching ads, or stop for your approval wherever you want it to." },
  { title: "Everything is on the record", body: "Each action is logged, so you can see what was done, when, and what it was based on." },
];

export default function AiPage() {
  const w2d = PLATFORMS.find((p) => p.slug === "w2d-leadflow")!;
  const etrax = PLATFORMS.find((p) => p.slug === "etrax")!;
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="AI for owner-run companies" serviceType="AI design, development and operation" description={DESCRIPTION} path="/ai" />

      <PageHero
        form
        title="AI that does real work inside your company."
        lead="We build it. We fix it. You run it. It answers customers, fills the schedule and handles paperwork, inside the systems and processes your people already use."
        secondary={{ href: "#plate", label: "See what it can do" }}
      />

      <PlatformBand platform={w2d} title="The kind of system AI works inside." note="W2D LeadFlow is a system we built, not an example of AI. It is the real product, recorded live." />

      <Band>
        <BandHeading title="One request, handled by AI." />
        <SystemInMotion scenario="ai" />
        <BookACall />
      </Band>

      <Band tone="light" id="plate">
        <BandHeading title="What AI can take off your plate" lead="Most companies start with one. Pick the one that sounds like your week." />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {AI_USE_CASE_PAGES.map((p) => (
            <LinkCard key={p.path} href={p.path} title={p.name} body={p.short} />
          ))}
          <div className="mkt-accent flex flex-col justify-center gap-6 rounded-[20px] p-7 sm:p-9 lg:col-span-2">
            <h3 className="max-w-[16ch] text-[34px] leading-[1.02] sm:text-[48px]">Something else? We build that too.</h3>
            <BookACall />
          </div>
        </div>
      </Band>

      <Band>
        <BandHeading title="Or start with the bigger picture" className="sm:text-[44px]" />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {AI_KIND_PAGES.map((p) => (
            <LinkCard key={p.path} href={p.path} title={p.name} body={p.short} />
          ))}
        </div>
      </Band>

      <Split tone="light" photo="one-system" title="AI you can check." items={PRINCIPLES} flip cta />

      <Band tone="raised">
        <BandHeading title="How we put AI to work" />
        <MethodSteps
          build="We connect it to your systems, start it on one job, and test it beside your people for as long as you want."
          fix="We find where hours are lost and what is worth handing to AI. Sometimes the answer is a simpler fix, and we say so."
          run="We review what it did every month, correct it, and give it more to do whenever you want it to take more."
        />
        <BookACall />
      </Band>

      <Band>
        <BandHeading title="Already working overnight at etrax." lead="One of the platforms we built has an AI agent on the night shift." />
        <PlatformDetail platform={etrax} />
        <BookACall />
      </Band>

      <SixLinesBand title="AI is one of six things we do." photo="follow-the-steps" />

      <CtaBand heading="Find out what AI should take first." line="One call. Tell us where the hours go." />
    </div>
  );
}
