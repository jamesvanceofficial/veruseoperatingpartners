import { zoneName } from "@/shared/ownerTime";
import Link from "next/link";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { formatNumber } from "@/shared/format";
import { buildCatalog, tally } from "@/modules/marketingOps/attribution";
import { getReport, listOpenFlags } from "@/modules/marketingOps/data";
import { money, per, percent, plural } from "@/modules/marketingOps/format";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { inPeriod } from "@/modules/marketingOps/period";
import { trend } from "@/modules/marketingOps/trend";
import { LoadFailed, Panel, Quiet, Screen, SyncStatus, TrackingNote } from "@/modules/marketingOps/ui/Screen";
import { LeadQuality } from "@/modules/marketingOps/ui/LeadQuality";
import { AssistantPanel } from "@/modules/assistant/ui/AssistantPanel";
import { assistantStats } from "@/modules/assistant/staff";
import { TrendChart } from "@/modules/marketingOps/ui/TrendChart";

const HEAD = { title: "Overview", subtitle: "What the advertising costs and what it brings in. Every step is counted on the day it happened.", path: "/marketing" };

async function load(searchParams: SearchParams) {
  const ctx = await loadMarketing(searchParams);
  try {
    const [report, flags, chats] = await Promise.all([getReport(ctx.supabase, ctx.range, ctx.timeZone), listOpenFlags(ctx.supabase), assistantStats(ctx.supabase, ctx.range, ctx.timeZone)]);
    return { ctx, report, flags, chats };
  } catch (err) {
    logFailure("overview", err);
    return { ctx, report: null, flags: [], chats: [] };
  }
}

export default async function MarketingOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const { ctx, report, flags, chats } = await load(searchParams);
  if (!report) return <Screen {...HEAD} period={ctx.period}><LoadFailed /></Screen>;

  const catalog = buildCatalog(report);
  const { total: t, fromAds: a, outreach: o } = tally(report, catalog, ctx.range);
  const cur = ctx.settings.meta_currency;
  const meta = catalog.fromMeta;
  const of = (n: number, base: number, word: string) => (base > 0 ? `${percent(n / base)} of ${word}` : null);

  // Counts are everyone; `ads` says how many of them came from an ad.
  const steps: { label: string; value: string; rate: string | null; ads?: number; outreach?: number }[] = [
    ...(meta
      ? [
          { label: "Spent", value: money(t.spend, cur), rate: null },
          { label: "Impressions", value: formatNumber(t.impressions), rate: t.impressions ? `${money((t.spend / t.impressions) * 1000, cur)} per 1,000` : null },
          { label: "Link clicks", value: formatNumber(t.linkClicks), rate: of(t.linkClicks, t.impressions, "impressions") },
        ]
      : []),
    { label: "Visitors", value: formatNumber(t.visitors), rate: meta ? of(a.visitors, t.linkClicks, "link clicks") : null, ads: a.visitors, outreach: o.visitors },
    { label: "Leads", value: formatNumber(t.leads), rate: of(t.leads, t.visitors, "visitors"), ads: a.leads, outreach: o.leads },
    { label: "Not a fit", value: formatNumber(t.disqualified), rate: of(t.disqualified, t.leads, "leads"), ads: a.disqualified, outreach: o.disqualified },
    { label: "Qualified leads", value: formatNumber(t.qualified), rate: of(t.qualified, t.leads, "leads"), ads: a.qualified, outreach: o.qualified },
    { label: "Assessments finished", value: formatNumber(t.finished), rate: of(t.finished, t.leads, "leads"), ads: a.finished, outreach: o.finished },
    { label: "Calls booked", value: formatNumber(t.booked), rate: of(t.booked, t.finished, "finished"), ads: a.booked, outreach: o.booked },
    { label: "Calls held", value: formatNumber(t.held), rate: of(t.held, t.booked, "booked"), ads: a.held, outreach: o.held },
    { label: "Proposals", value: formatNumber(t.proposals), rate: of(t.proposals, t.held, "held"), ads: a.proposals, outreach: o.proposals },
    { label: "New clients", value: formatNumber(t.clients), rate: of(t.clients, t.proposals, "proposals"), ads: a.clients, outreach: o.clients },
    { label: "New monthly revenue", value: money(t.monthly, "USD"), rate: t.clients ? `${money(t.monthly / t.clients, "USD")} per client` : null },
  ];
  const costs: [string, number][] = [["click", t.linkClicks], ["lead, all leads", a.leads], ["qualified lead", a.qualified], ["finished assessment", a.finished], ["booked call", a.booked], ["held call", a.held], ["client", a.clients]];
  const points = trend(report, ctx.range);

  return (
    <Screen {...HEAD} period={ctx.period}>
      <SyncStatus ctx={ctx} hasCampaigns={meta} />

      <Panel title="Funnel" note={`Everyone who came to the site ${inPeriod(ctx.period)}. "From ads" is how many of them came from one of your ads or campaigns, "from outreach" from an outreach email.`}>
        <ol className="grid grid-cols-2 gap-x-4 gap-y-6 sm:flex sm:gap-0 sm:overflow-x-auto sm:pb-3" tabIndex={0} aria-label="Funnel, left to right">
          {steps.map((s) => (
            <li key={s.label} className="flex min-w-0 flex-col gap-1 sm:min-w-[82px] sm:flex-1 sm:border-l sm:border-[var(--hairline)] sm:px-2 sm:first:border-0 sm:first:pl-0">
              <span className="text-[14px] leading-tight text-[var(--muted)] sm:min-h-[3.9em] sm:text-[13px]">{s.label}</span>
              <span className="text-[28px] sm:text-[clamp(20px,1.7vw,28px)] font-bold leading-none tracking-[-0.03em] tabular-nums">{s.value}</span>
              <span className="text-[14px] leading-snug text-[var(--muted)]">{s.rate ?? " "}</span>
              {s.ads !== undefined ? <span className="text-[14px] leading-snug text-[var(--muted)]">{formatNumber(s.ads)} from ads</span> : null}
              {s.outreach ? <span className="text-[14px] leading-snug text-[var(--muted)]">{formatNumber(s.outreach)} from outreach</span> : null}
            </li>
          ))}
        </ol>
        {meta ? null : ctx.settings.meta_key_saved_at ? (
          <Quiet>Ad spend shows once a campaign is ticked in Settings.</Quiet>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <Quiet>Ad spend shows once the Facebook key is saved</Quiet>
            <LinkButton href="/settings/integrations">Open Integrations</LinkButton>
          </div>
        )}
      </Panel>

      <LeadQuality ctx={ctx} report={report} />

      <Panel title="Cost" note="Ad spend divided by the people who came from ads.">
        {meta ? (
          <dl className="grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-3 xl:grid-cols-7">
            {costs.map(([label, n]) => (
              <div key={label} className="flex flex-col-reverse justify-end gap-1">
                <dd className="text-[24px] font-bold leading-none tracking-[-0.03em] tabular-nums">{money(per(t.spend, n), cur)}</dd>
                <dt className="text-[14px] text-[var(--muted)]">Per {label}</dt>
              </div>
            ))}
          </dl>
        ) : (
          <Quiet>Costs need ad spend, which isn&apos;t connected yet.</Quiet>
        )}
      </Panel>

      <AssistantPanel stats={chats} period={inPeriod(ctx.period)} />

      <Panel title="Watch list" note="Checked every hour. You get one email for each new item, and it leaves the list by itself once it's fixed.">
        {flags.length ? (
          <ul className="flex flex-col gap-4">
            {flags.map((f) => (
              <li key={f.id} className="border-l-4 border-[var(--yellow)]! pl-4">
                <h3 className="text-[16px] leading-snug">{f.lead_id ? <Link href={`/marketing/leads/${f.lead_id}`} className="underline underline-offset-4">{f.title}</Link> : f.title}</h3>
                <p className="mt-1 max-w-[80ch] text-[14.5px] leading-relaxed text-[var(--muted)]">{f.detail}</p>
                <p className="mt-1 text-[14px] text-[var(--muted)]">Since <LocalTime value={f.opened_at} /></p>
              </li>
            ))}
          </ul>
        ) : (
          <Quiet>Nothing needs your attention.</Quiet>
        )}
      </Panel>

      <Panel title={`${points[0] && points[0].from !== points[0].to ? "Week by week" : "Day by day"}`} note={`Days are in ${zoneName(ctx.timeZone)} time.${meta && ctx.settings.meta_time_zone && ctx.settings.meta_time_zone !== ctx.timeZone ? ` Spend is by day in the ad account's time zone, ${ctx.settings.meta_time_zone.replace(/_/g, " ")}.` : ""}`}>
        {t.spend || t.leads || t.booked ? <TrendChart points={points} currency={cur} hasSpend={meta} /> : <Quiet>No {meta ? "spend, " : ""}leads or booked calls {inPeriod(ctx.period)}. {t.visitors ? `There were ${plural(t.visitors, "visitor")}.` : ""}</Quiet>}
      </Panel>
      <TrackingNote ctx={ctx} />
    </Screen>
  );
}
