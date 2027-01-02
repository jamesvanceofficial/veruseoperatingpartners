import { buildCatalog, tally } from "@/modules/marketingOps/attribution";
import { getReport } from "@/modules/marketingOps/data";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { outreachRows, toRows, warmRows } from "@/modules/marketingOps/rows";
import { inPeriod } from "@/modules/marketingOps/period";
import { CampaignTable } from "@/modules/marketingOps/ui/CampaignTable";
import { LoadFailed, Panel, Quiet, Screen, SyncStatus } from "@/modules/marketingOps/ui/Screen";

const HEAD = { title: "Campaigns", subtitle: "What each campaign, ad set and ad cost, and what came of it. Open a row to see what is inside, and choose an ad to see its own funnel and leads.", path: "/marketing/campaigns" };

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
          <CampaignTable key={ctx.period} rows={[...toRows(catalog, counts, ctx.period), ...outreachRows(counts, catalog), ...warmRows(counts)]} unattributed={counts.unattributed} total={counts.total} currency={ctx.settings.meta_currency} fromMeta={catalog.fromMeta} rename />
          <p className="max-w-[90ch] text-[14px] leading-relaxed text-[var(--muted)]">
            {catalog.fromMeta
              ? "Leads are counted by COMPASS: people whose details were saved, matched to the ad they clicked. Leads per Meta is Facebook's own count, which also includes people it links to an ad they only saw. Unattributed is everyone whose link named no ad or campaign ticked in Settings."
              : "Rename changes what COMPASS calls a campaign, ad set or ad, nothing at Facebook. Names you type are kept; the rest fill in by themselves once the Facebook key is saved. Unattributed is everyone who came without a campaign tag."}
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
