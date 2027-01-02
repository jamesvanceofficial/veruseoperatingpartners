// Pure. Which ad a person came from.
//
// A person belongs to an ad when their utm_content is that ad's Meta ID;
// failing that, to an ad set when their utm_term is its ID, and to a campaign when their utm_campaign is its ID or name.
// Anyone else is unattributed. Until Meta is connected, the utm values
// themselves stand in for the campaigns and ads.
import { nameFinder, NO_CAMPAIGN_NAME, NOT_LOADED, shortAd, type AdNameKind, type FindName } from "./names";
import type { AdFigures, MarketingReport, MetaAd, MetaAdSet, MetaCampaign, ReportPerson, Tags } from "./types";

export type Match = { campaignId: string; adSetId: string | null; adId: string | null };
export type Catalog = {
  /** False: built from utm values, so there is no spend to show. */
  fromMeta: boolean;
  campaigns: MetaCampaign[];
  adSets: MetaAdSet[];
  ads: MetaAd[];
  /** What our links call a campaign, to its id, for a campaign whose name reads differently. */
  tags?: Map<string, string>;
  /** Names of outreach campaigns, by the tag on their links. */
  find?: FindName;
};

/** Stage 64: they came through an outreach email, which is a source of its own and never an ad. */
export const isOutreach = (t: Tags): boolean => t.utmSource?.toLowerCase() === "outreach";

/** Stage 76: an AI added them as a warm lead, from a list. Never an ad, though the list's name travels as a campaign. */
export const isWarm = (t: Tags): boolean => t.utmSource?.toLowerCase() === "list";
const isOurs = (t: Tags) => isOutreach(t) || isWarm(t);

/** "VOP | Leads | Start" and "vop-leads-start" are the same campaign. */
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const NO_CAMPAIGN = "(no campaign tag)";
const tagAdSetId = (t: Tags) => `${t.utmCampaign ?? NO_CAMPAIGN}|set|${t.utmTerm}`;
const tagAdId = (t: Tags) => `${t.utmCampaign ?? NO_CAMPAIGN}|${t.utmContent}`;
const ZERO: AdFigures = { spend: 0, impressions: 0, clicks: 0, linkClicks: 0, metaLeads: 0 };

export function buildCatalog(report: Pick<MarketingReport, "campaigns" | "adSets" | "ads" | "people" | "visitors" | "names">, extra: Tags[] = []): Catalog {
  const find = nameFinder(report.names);
  /** The saved name wins. Facebook's own stands in for it, unless it is only the number again. */
  const called = (kind: AdNameKind, code: string, given: string | null = null) => {
    const name = find(kind, code) ?? (given && given !== code ? given : null);
    return { name: name ?? NOT_LOADED, code, ...(name ? {} : { unnamed: true }) };
  };
  if (report.campaigns.length > 0) {
    const ids = new Set(report.campaigns.map((c) => c.id));
    return {
      fromMeta: true, find,
      campaigns: report.campaigns.map((c) => ({ ...c, ...called("campaign", c.id, c.name) })),
      adSets: report.adSets.map((s) => ({ ...s, ...called("ad_set", s.id, s.name) })),
      ads: report.ads.map((a) => ({ ...a, ...called("ad", a.id, a.name) })),
      tags: new Map((report.names ?? []).flatMap((n) => (n.kind === "campaign" && n.tag && ids.has(n.key) ? [[n.tag, n.key] as const] : []))),
    };
  }
  const campaigns = new Map<string, MetaCampaign>();
  const adSets = new Map<string, MetaAdSet>();
  const ads = new Map<string, MetaAd>();
  const all = [...report.visitors, ...report.people, ...extra];
  // Some clicks lose the ad set tag, so an ad's set is taken from any click on it that has one.
  const setOf = new Map(all.filter((t) => t.utmContent && t.utmTerm).map((t) => [tagAdId(t), tagAdSetId(t)]));
  for (const t of all) {
    if (isOurs(t)) continue;
    if (!t.utmCampaign && !t.utmContent) continue;
    const campaignId = t.utmCampaign ?? NO_CAMPAIGN;
    campaigns.set(campaignId, { id: campaignId, status: null, ...(t.utmCampaign ? called("campaign", t.utmCampaign) : { name: NO_CAMPAIGN_NAME }) });
    if (t.utmTerm) adSets.set(tagAdSetId(t), { id: tagAdSetId(t), ...called("ad_set", t.utmTerm), status: null, campaignId });
    if (t.utmContent) ads.set(tagAdId(t), { id: tagAdId(t), ...called("ad", t.utmContent), status: null, campaignId, adSetId: setOf.get(tagAdId(t)) ?? "", thumbnail: null, ...ZERO });
  }
  const byName = (a: MetaCampaign, b: MetaCampaign) => Number(a.unnamed ?? false) - Number(b.unnamed ?? false) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
  return { fromMeta: false, find, campaigns: [...campaigns.values()].sort(byName), adSets: [...adSets.values()].sort(byName), ads: [...ads.values()].sort(byName) };
}

export function matcher(catalog: Catalog): (t: Tags) => Match | null {
  const ads = new Map(catalog.ads.map((a) => [a.id, a]));
  const adSets = new Map(catalog.adSets.map((s) => [s.id, s]));
  const campaigns = new Map<string, string>();
  for (const c of catalog.campaigns) {
    if (!campaigns.has(slug(c.name))) campaigns.set(slug(c.name), c.id);
  }
  const ids = new Set(catalog.campaigns.map((c) => c.id));
  return (t) => {
    if (isOurs(t)) return null;
    const ad = t.utmContent ? ads.get(catalog.fromMeta ? t.utmContent : tagAdId(t)) : undefined;
    if (ad) return { campaignId: ad.campaignId, adSetId: ad.adSetId || null, adId: ad.id };
    const set = t.utmTerm ? adSets.get(catalog.fromMeta ? t.utmTerm : tagAdSetId(t)) : undefined;
    if (set) return { campaignId: set.campaignId, adSetId: set.id, adId: null };
    if (!t.utmCampaign) return null;
    const campaignId = ids.has(t.utmCampaign) ? t.utmCampaign : (catalog.tags?.get(t.utmCampaign) ?? (slug(t.utmCampaign) ? campaigns.get(slug(t.utmCampaign)) : undefined));
    return campaignId ? { campaignId, adSetId: null, adId: null } : null;
  };
}

export type Counts = AdFigures & { visitors: number; leads: number; disqualified: number; qualified: number; finished: number; booked: number; held: number; proposals: number; clients: number; monthly: number };
export const noCounts = (): Counts => ({ ...ZERO, visitors: 0, leads: 0, disqualified: 0, qualified: 0, finished: 0, booked: 0, held: 0, proposals: 0, clients: 0, monthly: 0 });

/** A lead is someone whose details were saved, counted on the day that happened. */
export const isLeadIn = (p: Pick<ReportPerson, "leadDay">, from: string | null, to: string) => p.leadDay !== null && (from === null || p.leadDay >= from) && p.leadDay <= to;

function addPerson(c: Counts, p: ReportPerson, lead: boolean): void {
  if (lead) {
    c.leads++;
    if (p.disqualified) c.disqualified++;
    else c.qualified++;
  }
  if (p.steps.assessment_finished) c.finished++;
  if (p.steps.call_booked) c.booked++;
  if (p.steps.call_held) c.held++;
  if (p.steps.proposal_created) c.proposals++;
  if (p.steps.client_won) {
    c.clients++;
    c.monthly += Number(p.monthly);
  }
}

export type Tally = {
  total: Counts;
  /** Everyone matched to an ad or a campaign. */
  fromAds: Counts;
  /** Everyone from an outreach email. */
  outreach: Counts;
  /** Everyone an AI added as a warm lead. */
  warm: Counts;
  unattributed: Counts;
  /** Everyone from outreach or added as a warm lead whose list we know, and each of those lists. */
  listed: Counts;
  lists: Map<string, { name: string; builder: string; counts: Counts }>;
  /** Outreach without a list: visits, and people from before there were lists. */
  unlisted: Counts;
  /** Keyed "outreach:<campaign tag>", "campaign:<id>", "adset:<id>" and "ad:<id>". */
  by: Map<string, Counts>;
};

/** Every count the Overview and Campaigns screens show, each person counted once. */
export function tally(report: MarketingReport, catalog: Catalog, range: { from: string | null; to: string }): Tally {
  const match = matcher(catalog);
  const out: Tally = { total: noCounts(), fromAds: noCounts(), outreach: noCounts(), warm: noCounts(), unattributed: noCounts(), listed: noCounts(), lists: new Map(), unlisted: noCounts(), by: new Map() };
  const at = (key: string) => {
    if (!out.by.has(key)) out.by.set(key, noCounts());
    return out.by.get(key)!;
  };
  const listOf = (l: ReportPerson["list"]) => {
    if (!l) return [out.unlisted];
    if (!out.lists.has(l.id)) out.lists.set(l.id, { name: l.name, builder: l.builder, counts: noCounts() });
    return [out.listed, out.lists.get(l.id)!.counts];
  };
  const from = (t: Tags & Pick<ReportPerson, "list">) =>
    isOutreach(t) ? [out.total, out.outreach, at(`outreach:${t.utmCampaign ?? NO_CAMPAIGN}`), ...listOf(t.list)] : isWarm(t) ? [out.total, out.warm, ...listOf(t.list)] : targets(match(t));
  const targets = (m: Match | null) =>
    m ? [out.total, out.fromAds, at(`campaign:${m.campaignId}`), ...(m.adSetId ? [at(`adset:${m.adSetId}`)] : []), ...(m.adId ? [at(`ad:${m.adId}`)] : [])] : [out.total, out.unattributed];

  for (const v of report.visitors) for (const c of from(v)) c.visitors += Number(v.n);
  const seen = new Set<string>();
  for (const p of report.people) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    for (const c of from(p)) addPerson(c, p, isLeadIn(p, range.from, range.to));
  }
  for (const a of catalog.ads) {
    for (const c of targets({ campaignId: a.campaignId, adSetId: a.adSetId || null, adId: a.id })) {
      c.spend += Number(a.spend);
      c.impressions += Number(a.impressions);
      c.clicks += Number(a.clicks);
      c.linkClicks += Number(a.linkClicks);
      c.metaLeads += Number(a.metaLeads);
    }
  }
  return out;
}

/** Only the people and visits from Outreach, or from everywhere else. */
export function bySource(report: MarketingReport, source: "outreach" | "ads" | null, catalog: Catalog): MarketingReport {
  if (!source) return report;
  const match = matcher(catalog);
  const keep = (t: Tags) => (source === "outreach" ? isOutreach(t) : match(t) !== null);
  return { ...report, visitors: report.visitors.filter(keep), people: report.people.filter(keep) };
}

/** Only the people and visits that came from one campaign and/or ad. */
export function filterReport(report: MarketingReport, catalog: Catalog, by: { campaign: string | null; ad: string | null }): MarketingReport {
  if (!by.campaign && !by.ad) return report;
  const match = matcher(catalog);
  const keep = (t: Tags) => {
    const m = match(t);
    return m !== null && (!by.campaign || m.campaignId === by.campaign) && (!by.ad || m.adId === by.ad);
  };
  return { ...report, visitors: report.visitors.filter(keep), people: report.people.filter(keep) };
}

/** Names for a list to choose from: two that aren't loaded yet are told apart by a number. */
export function choices(list: { id: string; name: string; unnamed?: boolean }[]): { value: string; label: string }[] {
  let n = 0;
  return list.map((x) => ({ value: x.id, label: x.unnamed ? `${x.name} (${++n})` : x.name }));
}

/** The ad behind a match, as a person would say it: its ad set's name, else the ad's own. Without an ad, the campaign. */
export function adLabel(catalog: Catalog, m: Match): string {
  const ad = m.adId ? catalog.ads.find((a) => a.id === m.adId) : undefined;
  return (m.adSetId ? catalog.adSets.find((s) => s.id === m.adSetId)?.name : undefined) ?? (ad ? shortAd(ad.name) : (catalog.campaigns.find((c) => c.id === m.campaignId)?.name ?? NOT_LOADED));
}

/** Where the qualified leads of a period came from, by name, most first. Adds up to the qualified total. */
export function qualifiedFrom(report: MarketingReport, catalog: Catalog, range: { from: string | null; to: string }): { name: string; n: number }[] {
  const match = matcher(catalog);
  const people = [...new Map(report.people.map((p) => [p.id, p])).values()].filter((p) => !p.disqualified && isLeadIn(p, range.from, range.to));
  const counts = new Map<string, number>();
  for (const p of people) {
    const m = match(p);
    const name = m ? adLabel(catalog, m) : isOurs(p) ? (p.list ? `the list ${p.list.name}` : isWarm(p) ? "Warm leads" : "Outreach") : "no ad";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
}
