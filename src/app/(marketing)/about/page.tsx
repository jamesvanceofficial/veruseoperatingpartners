import { Band, BandHeading, MethodSteps, PageHero, SixLinesBand, Tags } from "@/modules/marketing/blocks";
import { OperatorDiagram } from "@/modules/marketing/AboutIcons";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
import { DiagramHero } from "@/modules/marketing/DiagramHero";
import { IDENTITY } from "@/modules/marketing/positioning";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "About James Vance and VERUS Operating Partners",
  description: "James Vance leads VERUS OPERATING PARTNERS LLC, the operating partner for owner-run companies, working nationwide and in any industry.",
  path: "/about",
});

// James's approved bio. Never edit or paraphrase.
const FIRST_PARAGRAPH =
  "James Vance is an entrepreneur, business owner, investor, and operator with experience across real estate, oil and gas, telecommunications, security, construction, sales, and business development.";

const REMAINING_PARAGRAPHS = [
  "His background is rooted in building businesses, improving operations, developing systems and processes, and creating the structure companies need to grow. He has hands-on experience in business development, acquisitions, project management, sales leadership, operational systems, process improvement, and strategic relationship building.",
  "James brings an operator's mindset to VERUS Operating Partners, with a focus on identifying inefficiencies, building repeatable processes, strengthening execution, and helping businesses operate more effectively. His approach centers on creating scalable systems, improving accountability, and developing practical solutions that support long-term growth.",
  "Across investments, operating companies, and strategic partnerships, James focuses on disciplined execution, strong relationships, and building businesses that create durable long-term value.",
];

const SECTORS = ["Real Estate", "Oil & Gas", "Telecommunications", "Security", "Construction", "Sales", "Business Development"];

const CAPABILITIES = [
  "Business Development",
  "Acquisitions",
  "Project Management",
  "Sales Leadership",
  "Operational Systems",
  "Process Improvement",
  "Strategic Relationships",
];

export default function AboutPage() {
  return (
    <div className="flex flex-col">
      <PageHero
        title="James Vance"
        lead={FIRST_PARAGRAPH}
        visual={
          <DiagramHero>
            <OperatorDiagram className="h-full w-full" />
          </DiagramHero>
        }
      />

      <Band tone="light" className="lg:grid lg:grid-cols-[1fr_1.5fr] lg:items-start lg:gap-16">
        <BandHeading title="An operator's background." />
        <div className="flex flex-col gap-6">
          {REMAINING_PARAGRAPHS.map((p) => (
            <p key={p} className="max-w-[64ch] text-[18px] leading-relaxed">
              {p}
            </p>
          ))}
        </div>
      </Band>

      <Band className="lg:grid lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col gap-6">
          <h2 className="text-[30px] leading-tight sm:text-[38px]">Experience across</h2>
          <Tags items={SECTORS} />
        </div>
        <div className="flex flex-col gap-6">
          <h2 className="text-[30px] leading-tight sm:text-[38px]">Core capabilities</h2>
          <Tags items={CAPABILITIES} />
        </div>
      </Band>

      <Band tone="accent">
        <BandHeading title="Why VERUS exists" />
        <div className="flex flex-col gap-4 text-[20px] leading-relaxed sm:text-[26px] sm:leading-snug">
          {IDENTITY.whatItIs.map((line) => (
            <p key={line} className="max-w-[46ch]">
              {line}
            </p>
          ))}
        </div>
      </Band>

      <Band>
        <BandHeading title="How VERUS works" lead={IDENTITY.notThis} />
        <MethodSteps />
      </Band>

      <SixLinesBand />

      <CtaBand heading="Talk to your operating partner." line="One call about what's holding the company back and where you want it to go." />
    </div>
  );
}
