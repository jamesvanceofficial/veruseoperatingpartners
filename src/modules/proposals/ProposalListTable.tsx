import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import { BUILD_TIER_INFO } from "@/modules/assessments/buildTiers";
import { STATUS_LABELS, STATUS_TONE } from "./labels";
import type { ProposalListRow } from "./types";

export function ProposalListTable({ rows, partial }: { rows: ProposalListRow[]; partial?: boolean }) {
  const columns: TableColumn<ProposalListRow>[] = [
    {
      key: "org",
      header: "Client", sort: (p) => p.orgName,
      render: (p) => (
        <Link href={`/proposals/${p.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {p.orgName}
        </Link>
      ),
    },
    { key: "tier", header: "Build Tier", sort: (p) => (p.buildTier ? BUILD_TIER_INFO[p.buildTier].label : null), render: (p) => <span className="text-[var(--muted)]">{p.buildTier ? BUILD_TIER_INFO[p.buildTier].label : "—"}</span> },
    { key: "price", header: "Price", sort: (p) => p.buildPrice, align: "right", render: (p) => <span className="font-tabular font-semibold text-[var(--accent-text)]">{formatCurrency(p.buildPrice)}</span> },
    { key: "status", header: "Status", sort: (p) => STATUS_LABELS[p.status], render: (p) => <Badge tone={STATUS_TONE[p.status]}>{STATUS_LABELS[p.status]}</Badge> },
    { key: "date", header: "Date", sort: (p) => p.proposalDate, render: (p) => <span className="text-[var(--muted)]">{formatDate(p.proposalDate)}</span> },
    { key: "sent", header: "Sent", sort: (p) => p.sentAt, render: (p) => <span className="text-[var(--muted)]">{p.sentAt ? formatDate(p.sentAt) : "—"}</span> },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
