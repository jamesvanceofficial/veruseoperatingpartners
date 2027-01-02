// Pure. The campaign > ad set > ad tree the Marketing tables show.
import { noCounts, NO_CAMPAIGN, type Catalog, type Tally } from "./attribution";
import { NO_CAMPAIGN_NAME, NOT_LOADED, type AdNameKind } from "./names";
import { withQuery } from "./query";
import type { MetaCampaign } from "./types";
import type { Row } from "./ui/CampaignTable";

/** An ad set with one ad is one row, with the ad named beside it: its numbers would only be the same ones again. */
const fold = (r: Row): Row => (r.kind === "ad_set" && r.children?.length === 1 ? { ...r, children: undefined, thumbnail: r.children[0].thumbnail, only: r.children[0] } : r);

export function toRows(catalog: Catalog, counts: Tally, days: string): Row[] {
  const row = (kind: AdNameKind, key: string, x: MetaCampaign) => ({ key, kind, name: x.name, code: x.code, unnamed: x.unnamed, status: x.status, counts: counts.by.get(key) ?? noCounts() });
  const adRows = (campaignId: string, adSetId: string): Row[] =>
    catalog.ads.filter((a) => a.campaignId === campaignId && a.adSetId === adSetId).map((a) => ({ ...row("ad", `ad:${a.id}`, a), thumbnail: a.thumbnail, href: withQuery("/marketing/campaigns/ad", { id: a.id, days }) }));
  return catalog.campaigns.map((c) => ({
    ...row("campaign", `campaign:${c.id}`, c),
    children: [
      ...catalog.adSets.filter((s) => s.campaignId === c.id).map((s) => fold({ ...row("ad_set", `adset:${s.id}`, s), children: adRows(c.id, s.id) })),
      // Ads whose links never named their ad set.
      ...adRows(c.id, ""),
    ],
  }));
}

/** Outreach as a row of its own beside the ad campaigns, opened up by its campaigns. None until someone came from it. */
export function outreachRows(counts: Tally, catalog: Pick<Catalog, "find">): Row[] {
  if (!counts.outreach.visitors && !counts.outreach.leads) return [];
  const name = (tag: string) => (tag === NO_CAMPAIGN ? NO_CAMPAIGN_NAME : (catalog.find?.("outreach", tag) ?? NOT_LOADED));
  const children = [...counts.by].filter(([key]) => key.startsWith("outreach:")).map(([key, c]) => ({ key, name: name(key.slice("outreach:".length)), status: null, counts: c }));
  return [{ key: "outreach", name: "Outreach", status: null, counts: counts.outreach, children }];
}

/** Who an AI added as a warm lead, for the Campaigns screen. */
export const warmRows = (counts: Tally): Row[] => (counts.warm.leads ? [{ key: "warm", name: "Warm leads from a list", status: null, counts: counts.warm }] : []);

/** Outreach and warm leads by the list they came from and who built it. Together these rows count what outreachRows and warmRows count. */
export function listRows(counts: Tally): Row[] {
  const lists = [...counts.lists].map(([id, l]) => ({ key: `list:${id}`, name: `${l.name}, built by ${l.builder}`, href: `/marketing/outreach/lists/${id}`, status: null, counts: l.counts }));
  return [
    ...(lists.length ? [{ key: "lists", name: "Lists", status: null, counts: counts.listed, children: lists }] : []),
    ...(counts.unlisted.visitors || counts.unlisted.leads ? [{ key: "unlisted", name: lists.length ? "Outreach, no list" : "Outreach", status: null, counts: counts.unlisted }] : []),
  ];
}

/** Only the branches that brought in a lead. */
export const withLeads = (rows: Row[]): Row[] => rows.filter((r) => r.counts.leads > 0).map((r) => (r.children ? fold({ ...r, children: withLeads(r.children) }) : r));
