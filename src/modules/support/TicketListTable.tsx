import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatDateTime } from "@/shared/format";
import { STATUS_LABELS, STATUS_TONE, PRIORITY_LABELS, PRIORITY_TONE } from "./labels";
import { SlaBadge } from "./SlaBadge";
import { TICKET_PRIORITIES, type TicketListRow } from "./types";

export function TicketListTable({ rows, showOrgColumn = true, partial }: { rows: TicketListRow[]; showOrgColumn?: boolean; partial?: boolean }) {
  const columns: TableColumn<TicketListRow>[] = [
    {
      key: "subject",
      header: "Subject", sort: (t) => t.subject,
      render: (t) => (
        <Link href={`/support-tickets/${t.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {t.subject}
        </Link>
      ),
    },
    ...(showOrgColumn ? [{ key: "org", header: "Client", sort: (t: TicketListRow) => t.orgName, render: (t: TicketListRow) => <span className="text-[var(--muted)]">{t.orgName}</span> } as TableColumn<TicketListRow>] : []),
    { key: "status", header: "Status", sort: (t) => STATUS_LABELS[t.status], render: (t) => <Badge tone={STATUS_TONE[t.status]}>{STATUS_LABELS[t.status]}</Badge> },
    { key: "priority", header: "Priority", sort: (t) => TICKET_PRIORITIES.indexOf(t.priority), render: (t) => <Badge tone={PRIORITY_TONE[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge> },
    { key: "assigned", header: "Assigned", sort: (t) => t.assignedToName, render: (t) => <span className="text-[var(--muted)]">{t.assignedToName ?? "Unassigned"}</span> },
    { key: "opened", header: "Opened", sort: (t) => t.openedAt, render: (t) => <span className="text-[var(--muted)]">{formatDateTime(t.openedAt)}</span> },
    { key: "sla", header: "Response Due", sort: (t) => t.responseDueAt, render: (t) => <SlaBadge responseDueAt={t.responseDueAt} firstRespondedAt={t.firstRespondedAt} /> },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
