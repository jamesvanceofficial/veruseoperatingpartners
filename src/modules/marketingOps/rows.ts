// Pure. The campaign > ad set > ad tree the Marketing tables show.
import { noCounts, type Catalog, type Tally } from "./attribution";
import { withQuery } from "./query";
import type { Row } from "./ui/CampaignTable";

export function toRows(catalog: Catalog, counts: Tally, days: string): Row[] {
  const of = (key: string) => counts.by.get(key) ?? noCounts();
  const adRows = (campaignId: string, adSetId: string): Row[] =>
    catalog.ads.filter((a) => a.campaignId === campaignId && a.adSetId === adSetId).map((a) => ({ key: `ad:${a.id}`, name: a.name, status: a.status, thumbnail: a.thumbnail, href: withQuery("/marketing/campaigns/ad", { id: a.id, days }), counts: of(`ad:${a.id}`) }));
  return catalog.campaigns.map((c) => ({
    key: `campaign:${c.id}`,
    name: c.name,
    status: c.status,
    counts: of(`campaign:${c.id}`),
    children: [
      ...catalog.adSets.filter((s) => s.campaignId === c.id).map((s) => ({ key: `adset:${s.id}`, name: s.name, status: s.status, counts: of(`adset:${s.id}`), children: adRows(c.id, s.id) })),
      // Ads whose links never named their ad set.
      ...adRows(c.id, ""),
    ],
  }));
}

/** Outreach as a row of its own beside the ad campaigns, opened up by its campaigns. None until someone came from it. */
export function outreachRows(counts: Tally): Row[] {
  if (!counts.outreach.visitors && !counts.outreach.leads) return [];
  const children = [...counts.by].filter(([key]) => key.startsWith("outreach:")).map(([key, c]) => ({ key, name: key.slice("outreach:".length), status: null, counts: c }));
  return [{ key: "outreach", name: "Outreach", status: null, counts: counts.outreach, children }];
}

/** Only the branches that brought in a lead. */
export const withLeads = (rows: Row[]): Row[] => rows.filter((r) => r.counts.leads > 0).map((r) => (r.children ? { ...r, children: withLeads(r.children) } : r));
