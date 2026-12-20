import { Band, BandHeading, Columns, Tags } from "./blocks";
import { describeArea, SERVICE_AREAS, VA_RULES } from "./services";

/** The virtual-assistant terms and roles. Everything here comes from services.ts. */
export function VaRules() {
  const area = (slug: string) => SERVICE_AREAS.find((a) => a.slug === slug)!;
  const roles = area("virtual-assistance").configNames;
  const others = ["personal-assistants", "administration"].map(area);
  return (
    <>
      <Band tone="accent">
        <BandHeading title="The rules, stated plainly." />
        <Columns items={VA_RULES} cols={4} />
      </Band>
      <Band tone="light">
        <BandHeading title="Roles we place" />
        <Tags items={roles} />
        <Columns items={others.map((o) => ({ title: o.title, body: describeArea(o) }))} cols={2} />
      </Band>
    </>
  );
}
