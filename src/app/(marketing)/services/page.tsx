import { Band, BandHeading, BookACall, LinkList, MethodSteps, PageHero, PlatformBand, SixLineCards, Split } from "@/modules/marketing/blocks";
import { CtaBand, MidCta } from "@/modules/marketing/home/CtaBand";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { SystemInMotion } from "@/modules/marketing/motion/SystemInMotion";
import { SERVICE_ROUTES } from "@/modules/marketing/routes";
import { pageMetadata, ServiceJsonLd } from "@/modules/marketing/seo";
import { getServicePage } from "@/modules/marketing/servicePages";
import { describeArea, SERVICE_AREAS, SERVICES_PRICING_NOTE, SERVICE_TIMING, WHY_THROUGH_VERUS } from "@/modules/marketing/services";

const DESCRIPTION =
  "Six lines of business from one operating partner: AI, software and systems, systems and processes, advertising, social media and SEO, and virtual assistants.";

export const metadata = pageMetadata({ title: "Services: Six Lines, One Operating Partner | VERUS", description: DESCRIPTION, path: "/services" });

export default function ServicesPage() {
  const staffing = SERVICE_AREAS.filter((a) => a.slug === "personal-assistants" || a.slug === "administration");
  const radiant = PLATFORMS.find((p) => p.slug === "radiant-moments")!;
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="Operating partner services" serviceType="Operating partner for owner-run companies" description={DESCRIPTION} path="/services" />

      <PageHero
        form
        title="Six lines of work. One operating partner."
        lead="We build the AI, systems and processes the company runs on. Then we run the ads, the social media and the staffing on top."
        secondary={{ href: "#lines", label: "See all six" }}
      />

      <PlatformBand platform={radiant} title="Built by us, running now." note="Radiant Moments: the website, the booking funnel, the CRM behind it and the paid advertising pointed at all of it." />

      <Band>
        <BandHeading title="Every part feeds the same system." />
        <SystemInMotion scenario="services" />
        <BookACall />
      </Band>

      <Band tone="light" id="lines">
        <BandHeading title="What we do for you." />
        <SixLineCards />
      </Band>

      <MidCta />

      <Split photo="social-calendar" title="Marketing and people, on top of the system." lead="Marketing starts whenever you like. Assistants are placed after a build, and you manage them day to day.">
        <LinkList
          cols={1}
          items={SERVICE_ROUTES.map((r) => {
            const p = getServicePage(r);
            return { href: r, title: p.name };
          })}
        />
      </Split>

      <Split tone="raised" photo="paperwork-handled" title="Help in the office." items={staffing.map((a) => ({ title: a.title, body: describeArea(a) }))} flip cta />

      <Split tone="light" photo="six-lines-hub" title={WHY_THROUGH_VERUS.title} lead={WHY_THROUGH_VERUS.summary} items={WHY_THROUGH_VERUS.points.map((p) => ({ title: p.title, body: p.description }))} cta />

      <Band>
        <BandHeading title="How every line of work starts" />
        <MethodSteps />
        <BookACall />
      </Band>

      <Split tone="raised" photo="appointment-confirmed" title="When each one can start" lead={SERVICES_PRICING_NOTE} items={SERVICE_TIMING.map((t) => ({ title: `${t.services}: ${t.label.toLowerCase()}`, body: t.description }))} flip />

      <CtaBand heading="Not sure which one you need?" line="That is what the call is for. Tell us what's breaking and we'll tell you where we'd start." />
    </div>
  );
}
