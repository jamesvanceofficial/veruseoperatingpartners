// Pure. Turning Meta's answers into our rows.

const SITE = "verusoperatingpartners.com";

/** VERUS Operating Partners' own: the campaign is named VOP..., or the ad leads to our site. */
export const isVopName = (name: string) => /^\s*VOP/i.test(name);
export const pointsAtSite = (ad: { conversion_domain?: string; creative?: unknown }) => JSON.stringify([ad.conversion_domain, ad.creative]).toLowerCase().includes(SITE);

export type Insight = {
  ad_id: string;
  ad_name?: string;
  adset_id: string;
  adset_name?: string;
  date_start: string;
  spend?: string;
  impressions?: string;
  clicks?: string;
  inline_link_clicks?: string;
  ctr?: string;
  cpc?: string;
  actions?: { action_type: string; value: string }[];
};

/** Meta's own lead count. "lead" is already the total of the website and form leads, so they are never added to it. */
export function metaLeads(actions: Insight["actions"]): number {
  const of = (type: string) => Number(actions?.find((a) => a.action_type === type)?.value ?? 0);
  return of("lead") || of("offsite_conversion.fb_pixel_lead") + of("onsite_conversion.lead_grouped");
}

export const dailyRow = (i: Insight) => ({
  ad_id: i.ad_id,
  day: i.date_start,
  spend: Number(i.spend ?? 0),
  impressions: Number(i.impressions ?? 0),
  clicks: Number(i.clicks ?? 0),
  link_clicks: Number(i.inline_link_clicks ?? 0),
  ctr: i.ctr === undefined ? null : Number(i.ctr),
  cpc: i.cpc === undefined ? null : Number(i.cpc),
  meta_leads: metaLeads(i.actions),
});

/** A date range cut into pieces of at most `size` days. */
export function chunks(from: string, to: string, size: number): { since: string; until: string }[] {
  const out: { since: string; until: string }[] = [];
  const DAY = 86_400_000;
  const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
  for (let t = Date.parse(from); t <= Date.parse(to); t += size * DAY) out.push({ since: iso(t), until: iso(Math.min(t + (size - 1) * DAY, Date.parse(to))) });
  return out;
}
