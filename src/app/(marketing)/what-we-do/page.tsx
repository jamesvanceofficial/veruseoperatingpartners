import { THE_LINE } from "@/modules/marketing/positioning";
import { Band, BandHeading, BookACall, CheckList, MethodSteps, PageHero, PlatformBand, SixLinesBand } from "@/modules/marketing/blocks";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { Photo } from "@/modules/marketing/Photo";
import type { PhotoKey } from "@/modules/marketing/photos";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { IDENTITY } from "@/modules/marketing/positioning";
import { pageMetadata, ServiceJsonLd } from "@/modules/marketing/seo";
const DESCRIPTION =
  "VERUS is the operating partner for owner-run companies. We build the software and systems your company is missing, fix the biggest bottleneck first, and stay on to improve them every month while you run the business.";

export const metadata = pageMetadata({ title: "What We Do: Software and Systems, Built and Run | VERUS", description: DESCRIPTION, path: "/what-we-do" });

const BUILD_CATEGORIES: { title: string; photo: PhotoKey; description: string; includes: string[] }[] = [
  {
    title: "Websites",
    photo: "found-in-search",
    description: "A site built to generate and convert leads, not just describe the business.",
    includes: ["Fast and built for phones first", "A lead lands in the system, where someone sees it"],
  },
  {
    title: "Custom software",
    photo: "dispatch-map",
    description: "The system that runs the day: CRM, scheduling, tracking, billing, whatever the company needs.",
    includes: ["Built for the bottleneck we found", "One record instead of scattered spreadsheets", "Run by the team, not just the owner"],
  },
  {
    title: "Written processes",
    photo: "follow-the-steps",
    description: "Step-by-step processes anyone on the team can follow, built into the systems they describe.",
    includes: ["Written from how the work really happens", "Clear enough for a new hire to follow"],
  },
  {
    title: "Dashboards",
    photo: "one-system",
    description: "A clear view of what is happening in the company today.",
    includes: ["The numbers that predict trouble", "Pulled from the real records", "Checked in thirty seconds"],
  },
  {
    title: "Automations",
    photo: "follow-up-sequence",
    description: "Repetitive work handled by the system instead of a person.",
    includes: ["Aimed at the tasks your people named", "Built to fail safely and visibly"],
  },
  {
    title: "Documentation",
    photo: "paperwork-handled",
    description: "Everything written down, so the company doesn't depend on one person's memory.",
    includes: ["Pricing, process and who does what", "Organized so people can find it"],
  },
  {
    title: "Run every month",
    photo: "owner-leaving",
    description: "We stay on, keeping what we built running and current as the company changes.",
    includes: ["Hosting, uptime, security and backups handled", "Monthly hours for changes and new automations", "A regular system review"],
  },
];

export default function WhatWeDoPage() {
  const w2d = PLATFORMS.find((p) => p.slug === "w2d-leadflow")!;
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="Software and systems" serviceType="Business software and systems, built and operated" description={DESCRIPTION} path="/what-we-do" />

      <PageHero
        form
        title={THE_LINE}
        lead="We put the work of the company into one system: sold, scheduled, done and billed in the same place. Then we stay on as your operating partner, improving it every month while you run the business."
        secondary={{ href: "#software-and-systems", label: "See what we build" }}
      />

      <PlatformBand platform={w2d} title="One of them, in daily use." note="W2D LeadFlow runs from the first lead to the final invoice." />

      <Band>
        <BandHeading title="One job through one system." />
        <SystemInMotion scenario="software" />
      </Band>

      <Band tone="accent" className="lg:grid lg:grid-cols-[1.2fr_1fr] lg:items-center lg:gap-16">
        <div className="flex flex-col gap-7">
          <BandHeading title="A partner, not a vendor." />
          <div className="flex flex-col gap-4 text-[18px] leading-relaxed sm:text-[21px]">
            <p>{IDENTITY.notThis}</p>
            <p>
              {IDENTITY.whoWeServe} {IDENTITY.delivery}
            </p>
          </div>
          <BookACall />
        </div>
        <Photo name="partner-meeting" />
      </Band>

      <Band tone="light" id="software-and-systems">
        <BandHeading title="The software and systems we build." lead="We start with the parts your bottleneck needs and add whatever else you want built." />
        <BookACall />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-6">
          {BUILD_CATEGORIES.map((cat, i) => (
            <div key={cat.title} className={`overflow-hidden rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] ${i < 3 ? "lg:col-span-2" : "lg:col-span-3"} ${i === BUILD_CATEGORIES.length - 1 ? "sm:col-span-2 lg:col-span-3" : ""}`}>
              <Photo name={cat.photo} className="aspect-[16/8] rounded-none" />
              <div className="flex flex-col gap-3 p-6 sm:p-7">
                <h3 className="text-[25px] leading-tight">{cat.title}</h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted)]">{cat.description}</p>
                <CheckList items={cat.includes} />
              </div>
            </div>
          ))}
        </div>
        <BookACall />
      </Band>

      <Band>
        <BandHeading title="How we work with you" />
        <MethodSteps photos={["ai-front-desk", "owner-chaos", "owner-in-control"]} />
      </Band>

      <SixLinesBand title="Software and systems are one line of six." photo="virtual-assistant" />

      <CtaBand heading="Tell us what keeps breaking." line="One call. We'll tell you what we'd fix first." />
    </div>
  );
}
