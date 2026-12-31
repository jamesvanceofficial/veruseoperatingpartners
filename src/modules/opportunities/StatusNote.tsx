import { formatDate } from "@/shared/format";
import type { StatusReason } from "./status";

/** The plain reason beside a Disqualified, Lost, Nurture or Needs review badge. */
export function StatusNote({ status }: { status: StatusReason }) {
  return (
    <span className="block max-w-[70ch] whitespace-normal break-words text-[13px] leading-snug text-[var(--muted)]">
      {status.text} {status.who}{status.at ? `, ${formatDate(status.at)}` : ""}.
    </span>
  );
}
