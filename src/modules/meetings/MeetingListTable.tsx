import Link from "next/link";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { LocalTime } from "@/shared/ui/LocalTime";
import { MEETING_TYPE_LABELS, MEETING_TYPE_TONE } from "./labels";
import type { MeetingListRow } from "./types";

export function MeetingListTable({ rows, showOrgColumn = true, partial }: { rows: MeetingListRow[]; showOrgColumn?: boolean; partial?: boolean }) {
  const columns: TableColumn<MeetingListRow>[] = [
    {
      key: "title",
      header: "Meeting", sort: (row) => row.title,
      render: (row) => (
        <span className="flex flex-wrap items-center gap-2">
          <Link href={`/meetings/${row.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
            {row.title}
          </Link>
          {row.cancelled_at ? <Badge tone="red">Cancelled</Badge> : null}
        </span>
      ),
    },
    ...(showOrgColumn
      ? [
          {
            key: "orgName",
            header: "Organization", sort: (row: MeetingListRow) => row.orgName,
            render: (row: MeetingListRow) =>
              row.org_id ? (
                <Link href={`/organizations/${row.org_id}`} className="text-[var(--muted)] hover:text-[var(--text)]">
                  {row.orgName}
                </Link>
              ) : (
                <span className="text-[var(--muted)]">Internal</span>
              ),
          } as TableColumn<MeetingListRow>,
        ]
      : []),
    { key: "meeting_type", header: "Type", sort: (row) => MEETING_TYPE_LABELS[row.meeting_type], render: (row) => <Badge tone={MEETING_TYPE_TONE[row.meeting_type]}>{MEETING_TYPE_LABELS[row.meeting_type]}</Badge> },
    { key: "scheduled_at", header: "Date & Time", sort: (row) => row.scheduled_at, render: (row) => <LocalTime value={row.scheduled_at} /> },
    { key: "attendeeCount", header: "Attendees", sort: (row) => row.attendeeCount, align: "right", render: (row) => row.attendeeCount },
    {
      key: "openActionItemCount",
      header: "Open Action Items", sort: (row) => row.openActionItemCount,
      align: "right",
      render: (row) => (row.openActionItemCount > 0 ? <Badge tone="yellow">{row.openActionItemCount}</Badge> : "0"),
    },
  ];

  return <Table columns={columns} rows={rows} partial={partial} />;
}
