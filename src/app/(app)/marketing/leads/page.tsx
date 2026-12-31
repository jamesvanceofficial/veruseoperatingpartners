import Link from "next/link";
import { buildCatalog, isOutreach, matcher } from "@/modules/marketingOps/attribution";
import { getReport, listLeadReasons, listLeads } from "@/modules/marketingOps/data";
import { LEAD_FILTERS, nextAction, passesFilter } from "@/modules/marketingOps/leadStatus";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { inPeriod, oneParam } from "@/modules/marketingOps/period";
import { AutoSubmitFilters } from "@/modules/marketingOps/ui/AutoSubmitFilters";
import { LeadList } from "@/modules/marketingOps/ui/LeadList";
import { LeadQuality } from "@/modules/marketingOps/ui/LeadQuality";
import { LoadFailed, Panel, Quiet, Screen, withQuery } from "@/modules/marketingOps/ui/Screen";
import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES } from "@/modules/qualify/rules";
import { buttonClassName } from "@/shared/ui/buttonStyles";

const HEAD = { title: "Leads", subtitle: "Everyone who came in through the website, where they came from, and what COMPASS does for them next. Choose a business to open its page.", path: "/marketing/leads" };

async function load(searchParams: SearchParams) {
  const ctx = await loadMarketing(searchParams);
  const now = new Date().getTime();
  try {
    const [report, leads] = await Promise.all([getReport(ctx.supabase, ctx.range, ctx.timeZone), listLeads(ctx.supabase, ctx.range, ctx.timeZone)]);
    const reasons = await listLeadReasons(ctx.supabase, leads);
    return { ctx, now, data: { report, leads, reasons } };
  } catch (err) {
    logFailure("leads", err);
    return { ctx, now, data: null };
  }
}

export default async function MarketingLeadsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ctx, now, data } = await load(searchParams);
  if (!data) return <Screen {...HEAD} period={ctx.period}><LoadFailed /></Screen>;

  const catalog = buildCatalog(data.report, data.leads);
  const match = matcher(catalog);
  const show = LEAD_FILTERS.find((f) => f.key === oneParam(ctx.params.show))?.key ?? "";
  const ad = oneParam(ctx.params.ad) ?? "";
  const type = BUSINESS_TYPES.find((t) => t === oneParam(ctx.params.type)) ?? "";
  const leads = data.leads.filter((l) => passesFilter(l, show) && (!ad || (ad === "outreach" ? isOutreach(l) : match(l)?.adId === ad)) && (!type || l.businessType === type));

  return (
    <Screen {...HEAD} period={ctx.period} keep={{ show, ad, type }}>
      <LeadQuality ctx={ctx} report={data.report} />
      <div className="flex flex-col gap-5">
        <nav aria-label="Show" className="flex flex-wrap gap-2">
          {LEAD_FILTERS.map((f) => (
            <Link key={f.key} href={withQuery(HEAD.path, { days: ctx.period, show: f.key, ad, type })} aria-current={f.key === show ? "page" : undefined} className={buttonClassName({ variant: f.key === show ? "primary" : "secondary" })}>
              {f.label}
            </Link>
          ))}
        </nav>
        <AutoSubmitFilters path={HEAD.path} keep={{ days: ctx.period, show }} filters={[{ name: "ad", label: "Source", all: "Every source", value: ad, options: [{ value: "outreach", label: "Outreach" }, ...catalog.ads.map((a) => ({ value: a.id, label: a.name }))] }, { name: "type", label: "Business type", all: "Every type", value: type, options: BUSINESS_TYPES.map((t) => ({ value: t, label: BUSINESS_TYPE_LABELS[t] })) }]} />
      </div>
      {leads.length ? (
        <LeadList leads={leads} catalog={catalog} match={match} reasons={data.reasons} next={(l) => nextAction(l, ctx.automation, now)} />
      ) : (
        <Panel title="No leads to show">
          <Quiet>{data.leads.length ? "No lead in this period matches these filters." : `No one has sent a form, finished the assessment or booked a call ${inPeriod(ctx.period)}.`}</Quiet>
        </Panel>
      )}
    </Screen>
  );
}
