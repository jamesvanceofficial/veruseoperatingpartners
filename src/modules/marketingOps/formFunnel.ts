// Pure. The lead form as a funnel (Stage 74): how far each person got, and what they chose after it. Reaching a step
// means having reached the ones before it, so a number never goes up from one step to the next.
import { SENT, STEP_COUNT, STEP_NAMES, type StepNumber } from "../leadForm/steps";
import { isOutreach, matcher, type Catalog } from "./attribution";
import type { FunnelRow } from "./funnel";
import type { ReportPerson } from "./types";

type Person = Pick<ReportPerson, "id" | "steps" | "formStep" | "utmSource" | "utmCampaign" | "utmContent" | "utmTerm">;
export type FormCounts = { /** Steps 1 to 7. */ reached: number[]; finished: number; assessment: number; booking: number };

const once = <T extends { id: string }>(people: T[]): T[] => {
  const seen = new Set<string>();
  return people.filter((p) => !seen.has(p.id) && seen.add(p.id));
};
export function formCounts(people: Person[]): FormCounts {
  const all = once(people).filter((p) => p.formStep);
  const at = (n: number) => all.filter((p) => p.formStep! >= n).length;
  const sent = all.filter((p) => p.formStep! >= SENT);
  return {
    reached: Array.from({ length: STEP_COUNT }, (_, i) => at(i + 1)),
    finished: sent.length,
    assessment: sent.filter((p) => p.steps.next_assessment).length,
    booking: sent.filter((p) => p.steps.next_booking).length,
  };
}

export type FormFunnelRow = Omit<FunnelRow, "step"> & { step: string };
/** For the bars: the seven steps and the sent form, each against the one before. */
export const formRows = (c: FormCounts): FormFunnelRow[] =>
  [...c.reached, c.finished].map((count, i, list) => ({
    step: `form-${i + 1}`,
    label: i < STEP_COUNT ? `${i + 1}. ${STEP_NAMES[(i + 1) as StepNumber]}` : "Sent the form",
    count, rate: i && list[i - 1] ? count / list[i - 1] : null, lost: i ? list[i - 1] - count : null,
  }));

export type FormByAd = { key: string; name: string; counts: FormCounts };
/** One line per ad, most people first, and one for everyone who didn't come from an ad. They add up to all traffic. */
export function formByAd(people: Person[], catalog: Catalog): FormByAd[] {
  const match = matcher(catalog);
  const groups = new Map<string, { name: string; people: Person[] }>();
  for (const p of once(people)) {
    if (!p.formStep) continue;
    const m = match(p);
    const ad = m?.adId ? catalog.ads.find((a) => a.id === m.adId) : undefined;
    const set = m?.adSetId ? catalog.adSets.find((s) => s.id === m.adSetId) : undefined;
    const campaign = m ? catalog.campaigns.find((c) => c.id === m.campaignId) : undefined;
    const [key, name] = ad ? [`ad:${ad.id}`, ad.name] : set ? [`set:${set.id}`, `${set.name}, ad not known`] : campaign ? [`campaign:${campaign.id}`, `${campaign.name}, ad not known`] : isOutreach(p) ? ["outreach", "Outreach emails"] : ["none", "Not from an ad"];
    if (!groups.has(key)) groups.set(key, { name, people: [] });
    groups.get(key)!.people.push(p);
  }
  const last = (key: string) => Number(key === "none") * 2 + Number(key === "outreach");
  return [...groups].map(([key, g]) => ({ key, name: g.name, counts: formCounts(g.people) })).sort((a, b) => last(a.key) - last(b.key) || b.counts.reached[0] - a.counts.reached[0] || a.name.localeCompare(b.name));
}
