"use client";

import { useState } from "react";
import { formatMoney } from "@/shared/format";
import { monthLabel, type Totals } from "../rules";

type Bar = { month: string } & Totals;
const STEPS = [1, 2, 2.5, 5, 10];
/** A round number at or above the tallest bar. */
function ceiling(max: number): number {
  if (max <= 0) return 100;
  const unit = 10 ** Math.floor(Math.log10(max));
  return (STEPS.find((s) => s * unit >= max) ?? 10) * unit;
}

/** Money received beside costs, month by month. Point at, tap or tab to a month for its figures; the table under it has them all. */
export function MonthsChart({ months }: { months: Bar[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const top = ceiling(Math.max(...months.flatMap((m) => [m.received, m.costs])));
  const height = (n: number) => `${(Math.max(n, 0) / top) * 100}%`;
  const shown = open === null ? null : months[open];
  return (
    <figure className="glass-panel flex flex-col gap-4 p-5 sm:p-6">
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[14px]">
        <div className="flex gap-5 text-[var(--muted)]">
          <span className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[var(--mark)]" />Received</span>
          <span className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-[3px] bg-[var(--muted)]" />Costs</span>
        </div>
        <p aria-live="polite" className="text-[var(--muted)]">
          {shown ? (
            <>
              <strong className="font-semibold text-[var(--text)]">{monthLabel(shown.month)}</strong>: received <span className="text-[var(--text)]">{formatMoney(shown.received)}</span>, costs <span className="text-[var(--text)]">{formatMoney(shown.costs)}</span>, profit <span className="text-[var(--text)]">{formatMoney(shown.profit)}</span>
            </>
          ) : (
            "Choose a month for its figures."
          )}
        </p>
      </div>
      <div className="flex gap-3">
        <div aria-hidden="true" className="flex h-[220px] w-14 shrink-0 flex-col justify-between text-right text-[12px] leading-none text-[var(--muted)] tabular-nums">
          <span>{formatMoney(top)}</span>
          <span>{formatMoney(top / 2)}</span>
          <span>$0</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative flex h-[220px] border-b border-[var(--hairline-strong)]">
            <span aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-[var(--hairline)]" />
            <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-[var(--hairline)]" />
            {months.map((m, i) => (
              <button
                key={m.month}
                type="button"
                aria-label={`${monthLabel(m.month)}: received ${formatMoney(m.received)}, costs ${formatMoney(m.costs)}, profit ${formatMoney(m.profit)}`}
                onMouseEnter={() => setOpen(i)}
                onMouseLeave={() => setOpen(null)}
                onFocus={() => setOpen(i)}
                onBlur={() => setOpen(null)}
                onClick={() => setOpen(i)}
                className={`focus-ring relative flex h-full min-w-0 flex-1 items-end justify-center gap-[2px] rounded-t-[8px] px-[3px] ${open === i ? "bg-[color-mix(in_srgb,var(--text)_6%,transparent)]" : ""}`}
              >
                <span className="w-full max-w-[18px] rounded-t-[4px] bg-[var(--mark)]" style={{ height: height(m.received) }} />
                <span className="w-full max-w-[18px] rounded-t-[4px] bg-[var(--muted)]" style={{ height: height(m.costs) }} />
              </button>
            ))}
          </div>
          <div aria-hidden="true" className="flex pt-2 text-center text-[12px] text-[var(--muted)]">
            {months.map((m, i) => (
              <span key={m.month} className={`min-w-0 flex-1 ${i % 2 ? "max-sm:invisible" : ""}`}>
                {monthLabel(m.month, "short").slice(0, 3)}
                {i === 0 || m.month.endsWith("-01") ? <span className="block">{m.month.slice(0, 4)}</span> : null}
              </span>
            ))}
          </div>
        </div>
      </div>
      <figcaption className="sr-only">Money received and costs for each of the last 12 months. The same figures are in the table below.</figcaption>
    </figure>
  );
}
