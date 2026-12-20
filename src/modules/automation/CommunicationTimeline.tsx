import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import type { TimelineEntry } from "./data";

const TYPE = { email: "Email", call: "Call", note: "Note" } as const;

/** Everything in communication_log for one company, newest first. Staff only. */
export function CommunicationTimeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <Card className="flex flex-col gap-3">
      <p className="section-label">Communication</p>
      {entries.length === 0 ? (
        <p className="text-[12.5px] text-[var(--muted)]">Nothing sent or logged yet.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-[var(--hairline)]">
          {entries.map((e) => (
            <li key={e.id} className="py-3 first:pt-0 last:pb-0">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span className="flex min-w-0 flex-wrap items-center gap-2">
                    <Badge>{TYPE[e.type]}</Badge>
                    <span className="text-[13px] font-medium text-[var(--cream)]">{e.subject ?? "No subject"}</span>
                    {e.recipient ? <span className="break-all text-[12px] text-[var(--muted)]">to {e.recipient}</span> : null}
                  </span>
                  <span className="flex items-center gap-3 text-[12px] text-[var(--muted)]">
                    {e.result ? <Badge tone={e.result === "Sent" ? "green" : e.result.startsWith("Failed") ? "red" : "yellow"}>{e.result}</Badge> : null}
                    <LocalTime value={e.occurred_at} />
                  </span>
                </summary>
                <p className="mt-3 whitespace-pre-wrap text-[12.5px] leading-relaxed text-[var(--muted)]">{e.body}</p>
              </details>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
