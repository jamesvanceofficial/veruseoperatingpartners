import { Band, BandHeading, CheckList, MethodSteps, PageHero, PlatformDetail, SixLinesBand } from "@/modules/marketing/blocks";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { IconReveal } from "@/modules/marketing/IconReveal";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { IDENTITY } from "@/modules/marketing/positioning";
import { pageMetadata, ServiceJsonLd } from "@/modules/marketing/seo";
import {
  WebsiteIcon,
  SoftwareIcon,
  SopIcon,
  DashboardIcon,
  AutomationIcon,
  DocumentationIcon,
  SupportIcon,
} from "@/modules/marketing/CategoryIcons";

const DESCRIPTION =
  "VERUS is the operating partner that finds your biggest bottleneck, builds the software and systems that fix it, and stays on to run them every month.";

export const metadata = pageMetadata({ title: "What We Do: Software and Systems, Built and Run | VERUS", description: DESCRIPTION, path: "/what-we-do" });

const BUILD_CATEGORIES = [
  {
    index: "01",
    title: "Websites",
    icon: WebsiteIcon,
    description: "A site built to generate and convert leads, not just describe the business.",
    includes: [
      "Built to convert visitors into inquiries, not just look professional",
      "Fast, mobile-first, and structured around what actually drives a lead to reach out",
      "Connected to the rest of the system, so a lead lands where someone sees it",
    ],
  },
  {
    index: "02",
    title: "Custom software",
    icon: SoftwareIcon,
    description: "The system that runs the day: CRM, scheduling, tracking, billing, whatever the company needs.",
    includes: [
      "Built for the specific bottleneck we found, not a generic package",
      "One system of record instead of scattered spreadsheets and side tools",
      "Built to be run by the team, not just the owner",
    ],
  },
  {
    index: "03",
    title: "Written processes",
    icon: SopIcon,
    description: "Step-by-step processes anyone on the team can follow, built into the systems they describe.",
    includes: [
      "Written from how the work actually happens, not a generic template",
      "Specific enough that a new hire could follow them without asking the owner",
      "Kept as living documents tied to the system they describe, not a binder that goes stale",
    ],
  },
  {
    index: "04",
    title: "Dashboards",
    icon: DashboardIcon,
    description: "A clear view of what is happening in the company today.",
    includes: [
      "Built around the numbers that actually predict trouble, not vanity metrics",
      "Pulled from the real system of record, not manually updated spreadsheets",
      "Simple enough to check in thirty seconds, not a report nobody opens",
    ],
  },
  {
    index: "05",
    title: "Automations",
    icon: AutomationIcon,
    description: "Repetitive work taken off a person's plate and handled by the system instead.",
    includes: [
      "Aimed at the repetitive tasks your people named",
      "Built to fail safely and visibly, not silently break something downstream",
      "Documented alongside the SOP it replaces or supports",
    ],
  },
  {
    index: "06",
    title: "Documentation",
    icon: DocumentationIcon,
    description: "Everything written down, so the company doesn't depend on one person's memory.",
    includes: [
      "Pricing, process, and who-does-what captured in writing, not in someone's head",
      "Organized so it's actually findable, not a folder nobody opens",
      "Updated as part of the build, not treated as an afterthought",
    ],
  },
  {
    index: "07",
    title: "Run every month",
    icon: SupportIcon,
    description: "We stay on, keeping what we built running and current as the company changes.",
    includes: [
      "Hosting, uptime, security patching, and backups handled, not left to the client",
      "Included monthly hours for changes, new automations, and adjustments as the business changes",
      "A system review on a real cadence, not a one-time handoff and silence",
    ],
  },
];

export default function WhatWeDoPage() {
  const w2d = PLATFORMS.find((p) => p.slug === "w2d-leadflow")!;
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="Software and systems" serviceType="Business software and systems, built and operated" description={DESCRIPTION} path="/what-we-do" />

      <PageHero
        title="We fix how the company runs, and we stay."
        lead="As your operating partner, we put the work of the company into one system: sold, scheduled, done and billed in the same place. Then we run it with you every month."
        secondary={{ href: "#software-and-systems", label: "See what we build" }}
        visual={<SystemInMotion scenario="software" />}
      />

      <Band tone="accent" className="lg:grid lg:grid-cols-2 lg:items-start lg:gap-16">
        <BandHeading title="A partner, not a vendor." />
        <div className="flex flex-col gap-5 text-[18px] leading-relaxed sm:text-[20px]">
          <p>{IDENTITY.notThis}</p>
          <p>
            {IDENTITY.whoWeServe} {IDENTITY.delivery}
          </p>
        </div>
      </Band>

      <Band>
        <BandHeading title="How we work with you" />
        <MethodSteps />
      </Band>

      <Band tone="light" id="software-and-systems">
        <BandHeading title="The software and systems we build." lead="We start with the parts your bottleneck needs and add whatever else you want built." />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {BUILD_CATEGORIES.map((cat, i) => (
            <div
              key={cat.title}
              className={`flex flex-col gap-6 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-6 sm:flex-row sm:p-8 ${i === BUILD_CATEGORIES.length - 1 ? "lg:col-span-2" : ""}`}
            >
              <IconReveal className="shrink-0">
                <cat.icon className="h-24 w-24" />
              </IconReveal>
              <div className="flex flex-col gap-3">
                <h3 className="text-[24px] leading-tight">{cat.title}</h3>
                <p className="text-[16px] leading-relaxed text-[var(--muted)]">{cat.description}</p>
                <CheckList items={cat.includes} />
              </div>
            </div>
          ))}
        </div>
      </Band>

      <Band>
        <BandHeading title="One of them, in daily use." lead="W2D LeadFlow runs from the first lead to the final invoice." />
        <PlatformDetail platform={w2d} />
      </Band>

      <SixLinesBand title="Software and systems are one line of six." />

      <CtaBand heading="Tell us what keeps breaking." line="One call. We'll tell you what we'd fix first." />
    </div>
  );
}
