import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatDate } from "@/shared/format";
import { PRIORITIES, PROJECT_STATUS_LABELS, PROJECT_STATUS_TONE, PRIORITY_LABELS, PRIORITY_TONE } from "./labels";
import type { ProjectListRow } from "./types";

export function ProjectListTable({ rows, showOrgColumn = true, partial }: { rows: ProjectListRow[]; showOrgColumn?: boolean; partial?: boolean }) {
  const columns: TableColumn<ProjectListRow>[] = [
    {
      key: "name",
      header: "Project", sort: (row) => row.name,
      render: (row) => (
        <Link href={`/projects/${row.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {row.name}
        </Link>
      ),
    },
    ...(showOrgColumn
      ? [
          {
            key: "orgName",
            header: "Organization", sort: (row: ProjectListRow) => row.orgName,
            render: (row: ProjectListRow) => (
              <Link href={`/organizations/${row.org_id}`} className="text-[var(--muted)] hover:text-[var(--text)]">
                {row.orgName}
              </Link>
            ),
          } as TableColumn<ProjectListRow>,
        ]
      : []),
    { key: "status", header: "Status", sort: (row) => PROJECT_STATUS_LABELS[row.status], render: (row) => <Badge tone={PROJECT_STATUS_TONE[row.status]}>{PROJECT_STATUS_LABELS[row.status]}</Badge> },
    { key: "priority", header: "Priority", sort: (row) => PRIORITIES.indexOf(row.priority), render: (row) => <Badge tone={PRIORITY_TONE[row.priority]}>{PRIORITY_LABELS[row.priority]}</Badge> },
    { key: "ownerName", header: "Owner", sort: (row) => row.ownerName, render: (row) => row.ownerName ?? "Unassigned" },
    { key: "due_date", header: "Due", sort: (row) => row.due_date, render: (row) => formatDate(row.due_date) },
    { key: "completionPct", header: "Progress", sort: (row) => row.completionPct, align: "right", render: (row) => `${row.completionPct}%` },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
