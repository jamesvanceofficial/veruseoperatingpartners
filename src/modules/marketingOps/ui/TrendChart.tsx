"use client";

import { useState } from "react";
import type { TrendPoint } from "../trend";
import { money } from "../format";

const short = (day: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(new Date(`${day}T00:00:00Z`));
const name = (p: TrendPoint) => (p.from === p.to ? short(p.from) : `${short(p.from)} to ${short(p.to)}`);

/**
 * Spend, leads and booked calls, one above the other on the same days: they
 * have different units, so each has its own scale instead of sharing a
 * misleading one. Point at, tap or arrow through a day to read all three.
 */
export function TrendChart({ points, currency, hasSpend }: { points: TrendPoint[]; currency: string | null; hasSpend: boolean }) {
  const [active, setActive] = useState<number | null>(null);
  const rows = [
    ...(hasSpend ? [{ key: "spend" as const, label: "Spent", show: (n: number) => money(n, currency) }] : []),
    { key: "leads" as const, label: "Leads", show: String },
    { key: "booked" as const, label: "Booked calls", show: String },
  ];
  const shown = active === null ? null : points[active];
  const every = Math.ceil(points.length / 6);

  return (
    <div className="flex flex-col gap-4">
      <p className="min-h-6 text-[14.5px]" aria-live="polite">
        {shown ? `${name(shown)}: ${rows.map((r) => `${r.label.toLowerCase()} ${r.show(shown[r.key])}`).join(", ")}` : <span className="text-[var(--muted)]">Point at a day to read it.</span>}
      </p>
      <div
        tabIndex={0}
        role="img"
        aria-label={`${rows.map((r) => r.label).join(", ")} from ${short(points[0].from)} to ${short(points[points.length - 1].to)}. Use the arrow keys to read each day.`}
        className="flex flex-col gap-5 outline-offset-4"
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setActive((i) => Math.min(points.length - 1, Math.max(0, (i ?? points.length) + (e.key === "ArrowRight" ? 1 : -1))));
        }}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        {rows.map((r) => {
          const top = Math.max(...points.map((p) => p[r.key]));
          return (
            <div key={r.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="font-semibold">{r.label}</span>
                <span className="text-[var(--muted)]">{top > 0 ? `Highest: ${r.show(top)}` : "None in this period"}</span>
              </div>
              <div className="flex h-20 border-b border-[var(--hairline-strong)]">
                {points.map((p, i) => (
                  <div key={p.from} className="flex h-full min-w-0 flex-1 items-end justify-center px-px" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
                    <div className="w-full max-w-6 rounded-t-[4px] bg-[var(--gold)]" style={{ height: top ? `${(p[r.key] / top) * 100}%` : 0, opacity: active === null || active === i ? 1 : 0.4 }} />
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        <div className="flex text-[12px] text-[var(--muted)]" aria-hidden="true">
          {points.map((p, i) => (
            <span key={p.from} className="relative h-4 min-w-0 flex-1">
              {(points.length - 1 - i) % every === 0 ? <span className={i === points.length - 1 ? "absolute right-0 whitespace-nowrap" : i === 0 ? "absolute left-0 whitespace-nowrap" : `absolute left-1/2 -translate-x-1/2 whitespace-nowrap ${((points.length - 1 - i) / every) % 2 ? "max-sm:hidden" : ""}`}>{short(p.from)}</span> : null}
            </span>
          ))}
        </div>
      </div>
      <details className="text-[13.5px] text-[var(--muted)]">
        <summary className="min-h-11 cursor-pointer py-2.5">Show as a table</summary>
        <div className="max-h-72 overflow-auto">
          <table className="w-full max-w-lg">
            <thead>
              <tr>
                <th className="section-label py-2 text-left">Day</th>
                {rows.map((r) => (
                  <th key={r.key} className="section-label py-2 text-right">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {[...points].reverse().map((p) => (
                <tr key={p.from} className="border-t border-[var(--hairline)] text-[var(--cream)]">
                  <td className="py-2">{name(p)}</td>
                  {rows.map((r) => (
                    <td key={r.key} className="py-2 text-right tabular-nums">
                      {r.show(p[r.key])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
