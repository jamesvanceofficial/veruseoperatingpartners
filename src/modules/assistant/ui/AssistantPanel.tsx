import { percent } from "@/modules/marketingOps/format";
import { Panel, Quiet } from "@/modules/marketingOps/ui/Screen";
import { formatNumber } from "@/shared/format";
import { Table } from "@/shared/ui/Table";
import type { SourceStats } from "../staff";

const rate = (s: Pick<SourceStats, "started" | "booked">) => (s.started ? percent(s.booked / s.started) : "—");

/** Stage 67 — what the assistant does, by where the people came from. */
export function AssistantPanel({ stats, period }: { stats: SourceStats[]; period: string }) {
  const total = stats.reduce((t, s) => ({ source: "All sources", started: t.started + s.started, booked: t.booked + s.booked }), { source: "All sources", started: 0, booked: 0 });
  const rows = stats.length > 1 ? [...stats, total] : stats;
  return (
    <Panel title="Assistant" note={`Website chats people wrote in and calls the assistant booked ${period}. Booked calls include ones from email and texts.`}>
      {rows.length ? (
        <Table
          label="Assistant by source"
          rows={rows.map((s) => ({ ...s, id: s.source }))}
          columns={[
            { key: "source", header: "Source", render: (s) => s.source },
            { key: "started", header: "Chats started", align: "right", render: (s) => formatNumber(s.started) },
            { key: "booked", header: "Calls booked", align: "right", render: (s) => formatNumber(s.booked) },
            { key: "rate", header: "Booking rate", align: "right", render: rate },
          ]}
        />
      ) : (
        <Quiet>No chats {period}.</Quiet>
      )}
    </Panel>
  );
}
