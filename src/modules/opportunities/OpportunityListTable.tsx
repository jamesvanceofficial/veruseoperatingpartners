import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import { PIPELINE_STAGES, STAGE_LABELS, STAGE_TONE } from "./labels";
import type { OpportunityListRow } from "./types";

export function OpportunityListTable({
  rows,
  showOrgColumn = true,
}: {
  rows: OpportunityListRow[];
  showOrgColumn?: boolean;
}) {
  const columns: TableColumn<OpportunityListRow>[] = [
    {
      key: "name",
      header: "Name", sort: (row) => row.name,
      render: (row) => (
        <Link href={`/crm-pipeline/${row.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {row.name}
        </Link>
      ),
    },
    ...(showOrgColumn
      ? [
          {
            key: "orgName",
            header: "Organization", sort: (row: OpportunityListRow) => row.orgName,
            render: (row: OpportunityListRow) => (
              <Link href={`/organizations/${row.org_id}`} className="text-[var(--muted)] hover:text-[var(--text)]">
                {row.orgName}
              </Link>
            ),
          } as TableColumn<OpportunityListRow>,
        ]
      : []),
    { key: "stage", header: "Stage", sort: (row) => PIPELINE_STAGES.indexOf(row.stage), render: (row) => <span className="inline-flex flex-wrap gap-1.5"><Badge tone={STAGE_TONE[row.stage]}>{STAGE_LABELS[row.stage]}</Badge>{row.needsReview ? <Badge tone="yellow">Needs review</Badge> : null}</span> },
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

  return <Table columns={columns} rows={rows} />;
}
