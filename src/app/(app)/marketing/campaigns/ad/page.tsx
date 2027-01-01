import { notFound } from "next/navigation";
import { buildCatalog, filterReport, matcher, noCounts, tally } from "@/modules/marketingOps/attribution";
import { getReport, listLeadReasons, listLeads } from "@/modules/marketingOps/data";
import { nameFinder, NOT_LOADED } from "@/modules/marketingOps/names";
import { RenameAd } from "@/modules/marketingOps/ui/RenameAd";
import { money, per, statusText } from "@/modules/marketingOps/format";
import { countSteps, funnelRows } from "@/modules/marketingOps/funnel";
import { nextPlanned } from "@/modules/followups/data";
import { nextAction } from "@/modules/marketingOps/leadStatus";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { inPeriod, oneParam } from "@/modules/marketingOps/period";
import { FunnelBars } from "@/modules/marketingOps/ui/FunnelBars";
import { LeadList } from "@/modules/marketingOps/ui/LeadList";
import { LoadFailed, Panel, Quiet, Screen, SyncStatus, TrackingNote, withQuery } from "@/modules/marketingOps/ui/Screen";
import { formatNumber } from "@/shared/format";

const PATH = "/marketing/campaigns/ad";

async function load(searchParams: SearchParams) {
  const ctx = await loadMarketing(searchParams);
  const id = oneParam(ctx.params.id);
  if (!id) notFound();
  const now = new Date().getTime();
  try {
    const [report, leads] = await Promise.all([getReport(ctx.supabase, ctx.range, ctx.timeZone), listLeads(ctx.supabase, ctx.range, ctx.timeZone)]);
    const [reasons, planned] = await Promise.all([listLeadReasons(ctx.supabase, leads), nextPlanned(ctx.supabase, leads.map((l) => l.id), now)]);
    return { ctx, id, now, report, leads, reasons, planned };
  } catch (err) {
    logFailure("ad", err);
    return { ctx, id, now, report: null, leads: [], reasons: new Map() as Awaited<ReturnType<typeof listLeadReasons>>, planned: new Map() as Awaited<ReturnType<typeof nextPlanned>> };
  }
}

/** One ad: its own funnel and the leads it produced. */
export default async function AdPage({ searchParams }: { searchParams: SearchParams }) {
  const { ctx, id, now, report, leads, reasons, planned } = await load(searchParams);
  const back = { href: withQuery("/marketing/campaigns", { days: ctx.period }), label: "Ads" };
  const frame = { path: PATH, period: ctx.period, keep: { id }, back };
  if (!report) return <Screen title="Ad" subtitle="" {...frame}><LoadFailed /></Screen>;

  const catalog = buildCatalog(report, leads);
  const ad = catalog.ads.find((a) => a.id === id);
  if (!ad) {
    // Without Meta, an ad is only known by its visits: none in this period, nothing to name.
    if (catalog.fromMeta) notFound();
    return (
      <Screen title={nameFinder(report.names)("ad", id.split("|").pop()) ?? NOT_LOADED} subtitle="" {...frame}>
        <Panel title="Nothing in this period"><Quiet>Nobody came from this ad {inPeriod(ctx.period)}. Try a longer period.</Quiet></Panel>
      </Screen>
    );
  }
  const match = matcher(catalog);
  const campaign = catalog.campaigns.find((c) => c.id === ad.campaignId);
  const counts = tally(report, catalog, ctx.range).by.get(`ad:${id}`) ?? noCounts();
  const mine = leads.filter((l) => match(l)?.adId === id);
  const cur = ctx.settings.meta_currency;

  return (
    <Screen title={ad.name} subtitle={`Campaign: ${campaign?.name ?? "unknown"}${catalog.fromMeta ? `. ${statusText(ad.status)}.` : ""}`} {...frame}>
      {ad.code ? (
        <div className="flex flex-wrap items-center gap-x-3">
          <RenameAd kind="ad" code={ad.code} name={ad.unnamed ? null : ad.name} />
          {ad.unnamed ? <span className="text-[12px] text-[var(--muted)]">{ad.code}</span> : null}
        </div>
      ) : null}
      <SyncStatus ctx={ctx} hasCampaigns={catalog.fromMeta} />
      {catalog.fromMeta ? (
        <Panel>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-6">
            {[
              ["Spent", money(counts.spend, cur)],
              ["Impressions", formatNumber(counts.impressions)],
              ["Link clicks", formatNumber(counts.linkClicks)],
              ["Leads per Meta", formatNumber(counts.metaLeads)],
              ["Cost per lead", money(per(counts.spend, counts.leads), cur)],
              ["Cost per booked call", money(per(counts.spend, counts.booked), cur)],
            ].map(([label, value]) => (
              <div key={label} className="flex flex-col-reverse justify-end gap-1">
                <dd className="text-[24px] font-bold leading-none tracking-[-0.03em] tabular-nums">{value}</dd>
                <dt className="text-[14px] text-[var(--muted)]">{label}</dt>
              </div>
            ))}
          </dl>
        </Panel>
      ) : null}
      <Panel title="Funnel" note="People who came from this ad.">
        <FunnelBars rows={funnelRows(countSteps(filterReport(report, catalog, { campaign: null, ad: id })))} />
      </Panel>
      <section className="flex flex-col gap-4">
        <h2 className="text-[20px]">Leads from this ad</h2>
        {mine.length ? <LeadList leads={mine} catalog={catalog} match={match} reasons={reasons} next={(l) => nextAction(l, ctx.automation, now, planned.get(l.id))} /> : <Quiet>No leads from this ad {inPeriod(ctx.period)}.</Quiet>}
      </section>
      <TrackingNote ctx={ctx} />
    </Screen>
  );
}
