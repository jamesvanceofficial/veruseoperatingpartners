import { Band, BandHeading, Columns, LinkCard, LinkList, MethodSteps, PageHero, PlatformDetail, SixLinesBand } from "@/modules/marketing/blocks";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { pageMetadata, ServiceJsonLd } from "@/modules/marketing/seo";
import { AI_KIND_PAGES, AI_USE_CASE_PAGES } from "@/modules/marketing/servicePages";

const DESCRIPTION =
  "AI that answers, schedules, dispatches and handles the paperwork inside owner-run companies. Designed, built and run by VERUS, your operating partner.";

export const metadata = pageMetadata({ title: "AI That Does Real Work in Your Company | VERUS", description: DESCRIPTION, path: "/ai" });

const PRINCIPLES = [
  { title: "It works from your facts", body: "The AI reads your schedule, your customers and your rules. You decide what it does when the answer isn't there." },
  { title: "You set the limits", body: "You decide how much it does on its own. It can run fully by itself, moving money, making calls, sending messages and launching ads, or stop for your approval wherever you want it to. We build it to your rules." },
  { title: "Everything is on the record", body: "Each action is logged in the system, so you can see what was done, when, and what it was based on." },
];

export default function AiPage() {
  const etrax = PLATFORMS.find((p) => p.slug === "etrax")!;
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="AI for owner-run companies" serviceType="AI design, development and operation" description={DESCRIPTION} path="/ai" />

      <PageHero
        wide
        title="AI that does real work inside your company."
        lead="We design it, build it and run it as your operating partner. It answers customers, fills the schedule, handles paperwork and keeps watch overnight, inside the systems and processes your people already use."
        secondary={{ href: "#plate", label: "See what it can do" }}
        visual={<SystemInMotion scenario="ai" />}
      />

      <Band tone="light" id="plate">
        <BandHeading title="What AI can take off your plate" lead="Most companies start with one. Pick the one that sounds like your week." />
        <LinkList items={AI_USE_CASE_PAGES.map((p) => ({ href: p.path, title: p.name, body: p.short }))} />
        <h3 className="text-balance pt-4 text-[26px] leading-tight sm:text-[32px]">Or start with the bigger picture</h3>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {AI_KIND_PAGES.map((p) => (
            <LinkCard key={p.path} href={p.path} title={p.name} body={p.short} />
          ))}
        </div>
      </Band>

      <Band>
        <BandHeading title="AI you can check." />
        <Columns items={PRINCIPLES} />
      </Band>

      <Band tone="raised">
        <BandHeading title="How we put AI to work" />
        <MethodSteps
          find="We look at where your people lose hours and where things get missed, and find the work worth handing to AI. Sometimes the answer is a simpler fix, and we say so."
          build="We connect it to your systems, start it on one job, and run it beside your people for as long as you want."
          run="We review what it did every month, correct it, and give it more to do whenever you want it to take more."
        />
      </Band>

      <Band>
        <BandHeading title="Already working overnight at etrax." lead="One of the platforms we built has an AI agent on the night shift." />
        <PlatformDetail platform={etrax} />
      </Band>

      <SixLinesBand title="AI is one of six things we do." />

      <CtaBand heading="Find out what AI should take first." line="One call. Tell us where the hours go." />
    </div>
  );
}
