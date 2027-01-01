import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import { SUPPORT_TIER_INFO } from "@/modules/assessments/buildTiers";
import { STATUS_LABELS, STATUS_TONE } from "./labels";
import type { SubscriptionListRow } from "./types";

export function SubscriptionListTable({ rows, showOrgColumn = true, partial }: { rows: SubscriptionListRow[]; showOrgColumn?: boolean; partial?: boolean }) {
  const columns: TableColumn<SubscriptionListRow>[] = [
    {
      key: "plan",
      header: "Plan", sort: (s) => s.planName,
      render: (s) => (
        <Link href={`/subscriptions/${s.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {s.planName}
        </Link>
      ),
    },
    ...(showOrgColumn ? [{ key: "org", header: "Client", sort: (s: SubscriptionListRow) => s.orgName, render: (s: SubscriptionListRow) => <span className="text-[var(--muted)]">{s.orgName}</span> } as TableColumn<SubscriptionListRow>] : []),
    { key: "tier", header: "Tier", sort: (s) => (s.supportTier ? SUPPORT_TIER_INFO[s.supportTier].label : null), render: (s) => <span className="text-[var(--muted)]">{s.supportTier ? SUPPORT_TIER_INFO[s.supportTier].label : "—"}</span> },
    { key: "status", header: "Status", sort: (s) => STATUS_LABELS[s.status], render: (s) => <Badge tone={STATUS_TONE[s.status]}>{STATUS_LABELS[s.status]}</Badge> },
    { key: "seats", header: "Seats", sort: (s) => s.seats, align: "right", render: (s) => <span className="font-tabular">{s.seats ?? "—"}</span> },
    { key: "renewal", header: "Renewal", sort: (s) => s.renewalDate, render: (s) => <span className="text-[var(--muted)]">{s.renewalDate ? formatDate(s.renewalDate) : "—"}</span> },
    { key: "mrr", header: "MRR", sort: (s) => s.mrr, align: "right", render: (s) => <span className="font-tabular font-semibold text-[var(--accent-text)]">{formatCurrency(s.mrr)}</span> },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
