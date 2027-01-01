import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { cn } from "@/shared/ui/cn";
import { formatDate } from "@/shared/format";
import { PRIORITIES, TASK_STATUS_LABELS, TASK_STATUS_TONE, PRIORITY_LABELS, PRIORITY_TONE } from "./labels";
import type { TaskListRow } from "./types";
import { ownerToday } from "@/shared/ownerTime";

function isOverdue(row: TaskListRow): boolean {
  if (!row.due_date || row.status === "complete" || row.status === "cancelled") return false;
  return row.due_date < ownerToday();
}

export function TaskListTable({ rows, showOrgColumn = true, partial }: { rows: TaskListRow[]; showOrgColumn?: boolean; partial?: boolean }) {
  const columns: TableColumn<TaskListRow>[] = [
    {
      key: "title",
      header: "Task", sort: (row) => row.title,
      render: (row) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link href={`/tasks/${row.id}/edit`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
            {row.title}
          </Link>
          {row.internal ? <Badge tone="neutral">Internal</Badge> : null}
        </span>
      ),
    },
    ...(showOrgColumn
      ? [
          {
            key: "orgName",
            header: "Organization", sort: (row: TaskListRow) => row.orgName,
            render: (row: TaskListRow) =>
              row.org_id ? (
                <Link href={`/organizations/${row.org_id}`} className="text-[var(--muted)] hover:text-[var(--text)]">
                  {row.orgName}
                </Link>
              ) : (
                <span className="text-[var(--muted)]">—</span>
              ),
          } as TableColumn<TaskListRow>,
        ]
      : []),
    {
      key: "projectName",
      header: "Project", sort: (row) => row.projectName,
      render: (row) => (row.project_id ? <Link href={`/projects/${row.project_id}`} className="text-[var(--muted)] hover:text-[var(--text)]">{row.projectName}</Link> : "—"),
    },
    { key: "assigneeName", header: "Assignee", sort: (row) => row.assigneeName, render: (row) => row.assigneeName ?? "Unassigned" },
    { key: "status", header: "Status", sort: (row) => TASK_STATUS_LABELS[row.status], render: (row) => <Badge tone={TASK_STATUS_TONE[row.status]}>{TASK_STATUS_LABELS[row.status]}</Badge> },
    { key: "priority", header: "Priority", sort: (row) => PRIORITIES.indexOf(row.priority), render: (row) => <Badge tone={PRIORITY_TONE[row.priority]}>{PRIORITY_LABELS[row.priority]}</Badge> },
    {
      key: "due_date",
      header: "Due", sort: (row) => row.due_date,
      render: (row) => <span className={cn(isOverdue(row) && "font-semibold text-[var(--red)]")}>{formatDate(row.due_date)}</span>,
    },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
