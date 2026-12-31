import Link from "next/link";
import { Card } from "@/shared/ui/Card";
import { Stat } from "@/shared/ui/Stat";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import { PRICING_HINT } from "./pricing";
import { STAGE_LABELS, STAGE_TONE } from "./labels";
import type { PipelineStats, OpportunityListRow } from "./types";

export function PipelineTotalValue({ stats }: { stats: PipelineStats }) {
  return <Stat label="Total Pipeline Value" value={formatCurrency(stats.totalValue)} hint={PRICING_HINT} tone="accent" />;
}

export function ValueByStageCard({ stats }: { stats: PipelineStats }) {
  return (
    <Card className="flex flex-col gap-1">
      <p className="mb-1 section-label">Value by Stage</p>
      <div className="flex flex-col divide-y divide-[var(--hairline)]">
        {stats.byStage.map((s) => (
          <div key={s.stage} className="grid grid-cols-[auto_minmax(0,1fr)] sm:grid-cols-[minmax(0,1fr)_auto_84px] items-center gap-x-3 gap-y-1 py-2.5">
            <span className="col-span-2 sm:col-span-1">
              <Badge tone={STAGE_TONE[s.stage]}>{STAGE_LABELS[s.stage]}</Badge>
            </span>
            <span className="text-[12.5px] text-[var(--muted)]">
              {s.count} {s.count === 1 ? "business" : "businesses"}
            </span>
            <span className="text-right font-tabular text-[14px] text-[var(--text)]">{formatCurrency(s.value)}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/** No h-full here deliberately: forcing it to match ValueByStageCard's height in a stretched grid row is what left a large empty void when there were few due items. Sized to its own content instead. */
export function NextActionsDue({ rows, todayIso }: { rows: OpportunityListRow[]; todayIso: string }) {
  return (
    <Card className="flex flex-col gap-2">
      <p className="section-label">Next Actions Due</p>
      {rows.length === 0 ? (
        <p className="text-[14px] text-[var(--muted)]">Nothing due or overdue.</p>
      ) : (
        <div className="flex flex-col divide-y divide-[var(--hairline)]">
          {rows.map((r) => {
            const overdue = Boolean(r.next_action_date && r.next_action_date < todayIso);
            return (
              <Link key={r.id} href={`/organizations/${r.org_id}`} className="row-hover-lift flex items-center justify-between gap-3 py-2.5">
                <div>
                  <p className="text-[14px] font-medium text-[var(--text)]">{r.orgName}</p>
                  <p className="text-[12.5px] text-[var(--muted)]">
                    {r.next_action}
                  </p>
                </div>
                <Badge tone={overdue ? "red" : "yellow"}>{r.next_action_date ? formatDate(r.next_action_date) : "—"}</Badge>
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}
