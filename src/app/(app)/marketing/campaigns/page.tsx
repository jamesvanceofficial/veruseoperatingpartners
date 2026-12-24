import { buildCatalog, noCounts, tally, type Catalog, type Tally } from "@/modules/marketingOps/attribution";
import { getReport } from "@/modules/marketingOps/data";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { inPeriod } from "@/modules/marketingOps/period";
import { CampaignTable, type Row } from "@/modules/marketingOps/ui/CampaignTable";
import { LoadFailed, Panel, Quiet, Screen, SyncStatus, withQuery } from "@/modules/marketingOps/ui/Screen";

const HEAD = { title: "Campaigns", subtitle: "What each campaign, ad set and ad cost, and what came of it. Open a row to see what is inside, and choose an ad to see its own funnel and leads.", path: "/marketing/campaigns" };

function toRows(catalog: Catalog, counts: Tally, days: string): Row[] {
  const of = (key: string) => counts.by.get(key) ?? noCounts();
  const adRows = (keep: (a: Catalog["ads"][number]) => boolean): Row[] =>
    catalog.ads.filter(keep).map((a) => ({ key: `ad:${a.id}`, name: a.name, status: a.status, thumbnail: a.thumbnail, href: withQuery("/marketing/campaigns/ad", { id: a.id, days }), counts: of(`ad:${a.id}`) }));
  return catalog.campaigns.map((c) => ({
    key: `campaign:${c.id}`,
    name: c.name,
    status: c.status,
    counts: of(`campaign:${c.id}`),
    children: catalog.fromMeta
      ? catalog.adSets.filter((s) => s.campaignId === c.id).map((s) => ({ key: `adset:${s.id}`, name: s.name, status: s.status, counts: of(`adset:${s.id}`), children: adRows((a) => a.adSetId === s.id) }))
      : adRows((a) => a.campaignId === c.id),
  }));
}

export default async function CampaignsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await loadMarketing(searchParams);
  const report = await getReport(ctx.supabase, ctx.range, ctx.timeZone).catch((err) => logFailure("campaigns", err));
  if (!report) return <Screen {...HEAD} period={ctx.period}><LoadFailed /></Screen>;
  const catalog = buildCatalog(report);
  const counts = tally(report, catalog, ctx.range);

  return (
    <Screen {...HEAD} period={ctx.period}>
      <SyncStatus ctx={ctx} hasCampaigns={catalog.fromMeta} />
      {catalog.campaigns.length || counts.total.visitors || counts.total.leads ? (
        <>
          {/* A new period can bring different campaigns, so the table starts fresh with it. */}
          <CampaignTable key={ctx.period} rows={toRows(catalog, counts, ctx.period)} unattributed={counts.unattributed} total={counts.total} currency={ctx.settings.meta_currency} fromMeta={catalog.fromMeta} />
          <p className="max-w-[90ch] text-[13.5px] leading-relaxed text-[var(--muted)]">
            {catalog.fromMeta
              ? "Leads are counted by COMPASS: people whose details were saved, matched to the ad they clicked. Leads per Meta is Facebook's own count, which also includes people it links to an ad they only saw. Unattributed is everyone whose link named no ad or campaign ticked in Settings."
              : "Campaigns and ads are named by the tags on the links people clicked. Unattributed is everyone who came without a campaign tag."}
          </p>
        </>
      ) : (
        <Panel title="No campaigns to show">
          <Quiet>Nobody visited {inPeriod(ctx.period)}, from an ad or otherwise.</Quiet>
        </Panel>
      )}
    </Screen>
  );
}
