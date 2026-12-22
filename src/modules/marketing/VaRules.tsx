import { Split, Tags } from "./blocks";
import { describeArea, SERVICE_AREAS, VA_RULES } from "./services";

/** The virtual-assistant terms and roles. Everything here comes from services.ts. */
export function VaRules() {
  const area = (slug: string) => SERVICE_AREAS.find((a) => a.slug === slug)!;
  const roles = area("virtual-assistance").configNames;
  const others = ["personal-assistants", "administration"].map(area);
  return (
    <>
      <Split tone="accent" photo="virtual-assistant" title="The rules, stated plainly." items={VA_RULES} cta />
      <Split tone="light" photo="assistant-team" title="Roles we place" items={others.map((o) => ({ title: o.title, body: describeArea(o) }))}>
        <Tags items={roles} />
      </Split>
    </>
  );
}
