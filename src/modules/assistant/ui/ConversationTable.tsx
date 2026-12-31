import Link from "next/link";
import { Badge } from "@/shared/ui/Badge";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";
import { CHANNEL_LABELS, STATUS_LABELS, STATUS_TONE } from "../rules";
import type { ConversationRow } from "../staff";

export function ConversationTable({ rows }: { rows: ConversationRow[] }) {
  return (
    <Table
      rows={rows}
      label="Conversations"
      columns={[
        { key: "who", header: "Who", sort: (r) => r.lead?.full_name ?? "Visitor", render: (r) => <Link href={`/conversations/${r.id}`} className="text-link">{r.lead ? `${r.lead.full_name}, ${r.lead.company_name}` : "Website visitor"}</Link> },
        { key: "channel", header: "Channel", sort: (r) => r.channel, render: (r) => CHANNEL_LABELS[r.channel] },
        { key: "status", header: "Status", sort: (r) => r.status, render: (r) => <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABELS[r.status]}</Badge> },
        { key: "unread", header: "Unread", sort: (r) => r.unread, render: (r) => (r.unread ? <Badge tone="accent">{r.unread} new</Badge> : "None") },
        { key: "source", header: "From", sort: (r) => r.source, render: (r) => r.source },
        { key: "last", header: "Last message", sort: (r) => r.last_message_at, render: (r) => <LocalTime value={r.last_message_at} /> },
      ]}
    />
  );
}
