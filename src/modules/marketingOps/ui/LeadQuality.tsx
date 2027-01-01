import { buildCatalog, tally } from "../attribution";
import type { MarketingContext } from "../load";
import { inPeriod } from "../period";
import { outreachRows, toRows, withLeads } from "../rows";
import type { MarketingReport } from "../types";
import { CampaignTable } from "./CampaignTable";
import { Panel, Quiet } from "./Screen";

/** Qualified leads and leads that aren't a fit, by campaign, ad set and ad. */
export function LeadQuality({ ctx, report }: { ctx: MarketingContext; report: MarketingReport }) {
  const catalog = buildCatalog(report);
  const counts = tally(report, catalog, ctx.range);
  return (
    <Panel title="Lead quality by source" note="Only campaigns, ad sets, ads and outreach that brought in a lead. Open a row to see what is inside. A lead that needs your review counts as not a fit until you approve it.">
      {counts.total.leads ? (
        <CampaignTable key={ctx.period} rows={withLeads([...toRows(catalog, counts, ctx.period), ...outreachRows(counts, catalog)])} unattributed={counts.unattributed} total={counts.total} currency={null} fromMeta={catalog.fromMeta} only={["leads", "qualified", "disqualified"]} />
      ) : (
        <Quiet>No leads {inPeriod(ctx.period)}.</Quiet>
      )}
    </Panel>
  );
}
