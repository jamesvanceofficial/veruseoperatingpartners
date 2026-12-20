import { Band, BandHeading, Columns, LinkCard, PageHero, SixLineCards, MethodSteps } from "@/modules/marketing/blocks";
import { CtaBand } from "@/modules/marketing/home/CtaBand";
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
  return (
    <div className="flex flex-col">
      <ServiceJsonLd name="Operating partner services" serviceType="Operating partner for owner-run companies" description={DESCRIPTION} path="/services" />

      <PageHero
        wide
        title="Six lines of work. One operating partner."
        lead="We build the AI, systems and processes the company runs on. Then we run the ads, the social media and the staffing on top, so every part feeds the same system."
        secondary={{ href: "#lines", label: "See all six" }}
        visual={<SystemInMotion scenario="services" />}
      />

      <Band tone="light" id="lines">
        <BandHeading title="What we do for you." />
        <SixLineCards />
      </Band>

      <Band>
        <BandHeading title="Marketing and people, on top of the system." lead="We run the marketing for you, starting whenever you like. Assistants are placed after a build, and you manage them day to day." />
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {SERVICE_ROUTES.map((r) => {
            const p = getServicePage(r);
            return <LinkCard key={r} href={r} title={p.name} body={p.short} />;
          })}
        </div>
        <Columns items={staffing.map((a) => ({ title: a.title, body: describeArea(a) }))} cols={2} />
      </Band>

      <Band tone="raised">
        <BandHeading title={WHY_THROUGH_VERUS.title} lead={WHY_THROUGH_VERUS.summary} />
        <Columns items={WHY_THROUGH_VERUS.points.map((p) => ({ title: p.title, body: p.description }))} />
      </Band>

      <Band>
        <BandHeading title="How every line of work starts" />
        <MethodSteps />
      </Band>

      <Band tone="light">
        <BandHeading title="When each one can start" lead={SERVICES_PRICING_NOTE} />
        <Columns items={SERVICE_TIMING.map((t) => ({ title: `${t.services}: ${t.label.toLowerCase()}`, body: t.description }))} cols={2} />
      </Band>

      <CtaBand heading="Not sure which one you need?" line="That is what the call is for. Tell us what's breaking and we'll tell you where we'd start." />
    </div>
  );
}
