import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import { PIPELINE_STAGES, STAGE_LABELS, STAGE_TONE } from "./labels";
import { StatusNote } from "./StatusNote";
import type { OpportunityListRow } from "./types";

export function OpportunityListTable({ rows, partial }: { rows: OpportunityListRow[]; partial?: boolean }) {
  const columns: TableColumn<OpportunityListRow>[] = [
    {
      key: "name",
      header: "Business", sort: (row) => row.orgName,
      render: (row) => (
        <Link href={`/organizations/${row.org_id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {row.orgName}
        </Link>
      ),
    },
    {
      key: "stage", header: "Stage", sort: (row) => PIPELINE_STAGES.indexOf(row.stage),
      render: (row) => (
        <span className="flex flex-col items-start gap-1">
          <span className="inline-flex flex-wrap gap-1.5">
            <Badge tone={STAGE_TONE[row.stage]}>{STAGE_LABELS[row.stage]}</Badge>
            {row.status && row.status.label !== STAGE_LABELS[row.stage] ? <Badge tone={row.status.tone}>{row.status.label}</Badge> : null}
          </span>
          {row.status ? <StatusNote status={row.status} /> : null}
        </span>
      ),
    },
    { key: "ownerName", header: "Owner", sort: (row) => row.ownerName, render: (row) => row.ownerName ?? "—" },
    { key: "expected_value", header: "Value", sort: (row) => row.expected_value, align: "right", render: (row) => formatCurrency(row.expected_value) },
    {
      key: "probability",
      header: "Probability", sort: (row) => row.probability,
      align: "right",
      render: (row) => (row.probability !== null ? `${row.probability}%` : "—"),
    },
    {
      key: "next_action",
      header: "Next Action", sort: (row) => row.next_action_date,
      render: (row) => (row.next_action ? `${row.next_action}${row.next_action_date ? ` · ${formatDate(row.next_action_date)}` : ""}` : "—"),
    },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
