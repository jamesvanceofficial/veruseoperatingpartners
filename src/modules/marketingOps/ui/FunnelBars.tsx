import { formatNumber } from "@/shared/format";
import type { FunnelRow } from "../funnel";
import { percent, plural } from "../format";

/** The funnel as stepped bars: how many reached each step, and how many the step lost. */
export function FunnelBars({ rows }: { rows: (Omit<FunnelRow, "step"> & { step: string })[] }) {
  const top = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ol className="flex flex-col gap-3">
      {rows.map((r) => (
        <li key={r.step} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[11rem_1fr_13rem]">
          <span className="text-[14.5px] font-medium">{r.label}</span>
          <span className="h-7 overflow-hidden rounded-[6px] bg-[var(--ground)] max-sm:order-3 max-sm:col-span-2 max-sm:h-3" aria-hidden="true">
            <span className="block h-full rounded-[6px] bg-[var(--mark)]" style={{ width: `${(r.count / top) * 100}%`, minWidth: r.count ? 3 : 0 }} />
          </span>
          <span className="text-right text-[14px] tabular-nums sm:text-left">
            <strong className="font-semibold">{formatNumber(r.count)}</strong>
            {r.rate !== null ? <span className="text-[var(--muted)]">, {percent(r.rate)} of the step before</span> : null}
            {r.lost ? <span className="block text-[13px] text-[var(--muted)]">{plural(r.lost, "person", "people")} dropped off</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
