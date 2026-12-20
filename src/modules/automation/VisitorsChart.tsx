"use client";

import { useState } from "react";

type Day = { day: string; visitors: number; views: number };

const label = (day: string, long = false) =>
  new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", ...(long ? { weekday: "short" } : {}) }).format(new Date(`${day}T00:00:00Z`));

/** The smallest round number at or above the tallest bar that splits into whole steps. */
function niceTop(max: number): { top: number; step: number } {
  const raw = Math.max(1, max / 4);
  const size = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, [1, 2, 5, 10].map((m) => m * size).find((s) => s >= raw) ?? raw);
  return { step, top: Math.max(step, Math.ceil(max / step) * step) };
}

/** One bar per day. Hover, tap or arrow through for a day's figures; the same numbers are in the table below it. */
export function VisitorsChart({ daily }: { daily: Day[] }) {
  const [active, setActive] = useState<number | null>(null);
  const { top, step } = niceTop(Math.max(...daily.map((d) => d.visitors)));
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, i) => top - i * step);
  const every = Math.ceil(daily.length / 6);
  const shown = active === null ? null : daily[active];

  return (
    <div className="flex flex-col gap-3">
      <p className="min-h-5 text-[12.5px] text-[var(--cream)]" aria-live="polite">
        {shown ? `${label(shown.day, true)}: ${shown.visitors} visitor${shown.visitors === 1 ? "" : "s"}, ${shown.views} page view${shown.views === 1 ? "" : "s"}` : ""}
      </p>
      <div className="flex gap-3">
        <div className="relative h-52 w-7 shrink-0 text-right text-[11px] text-[var(--muted)]" aria-hidden="true">
          {ticks.map((t) => (
            <span key={t} className="absolute right-0 -translate-y-1/2" style={{ top: `${(1 - t / top) * 100}%` }}>
              {t}
            </span>
          ))}
        </div>
        <div className="min-w-0 flex-1">
          <div
            className="relative h-52 outline-offset-4"
            tabIndex={0}
            role="img"
            aria-label={`Visitors per day, ${label(daily[0].day)} to ${label(daily[daily.length - 1].day)}. Use the arrow keys to read each day.`}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
              e.preventDefault();
              setActive((i) => Math.min(daily.length - 1, Math.max(0, (i ?? daily.length) + (e.key === "ArrowRight" ? 1 : -1))));
            }}
            onBlur={() => setActive(null)}
            onPointerLeave={() => setActive(null)}
          >
            {ticks.map((t) => (
              <div key={t} className="absolute inset-x-0 border-t border-[var(--hairline)]" style={{ top: `${(1 - t / top) * 100}%` }} />
            ))}
            <div className="absolute inset-0 flex">
              {daily.map((d, i) => (
                <div key={d.day} className="flex h-full flex-1 items-end justify-center px-px" onPointerEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
                  <div
                    className="w-full max-w-6 rounded-t-[4px] bg-[var(--gold)]"
                    style={{ height: `${(d.visitors / top) * 100}%`, opacity: active === null || active === i ? 1 : 0.45 }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="mt-2 flex text-[11px] text-[var(--muted)]" aria-hidden="true">
            {daily.map((d, i) => (
              <span key={d.day} className="relative h-4 flex-1">
                {(daily.length - 1 - i) % every === 0 ? <span className={i === daily.length - 1 && daily.length > 14 ? "absolute right-0 whitespace-nowrap" : "absolute left-1/2 -translate-x-1/2 whitespace-nowrap"}>{label(d.day)}</span> : null}
              </span>
            ))}
          </div>
        </div>
      </div>
      <details className="text-[12px] text-[var(--muted)]">
        <summary className="cursor-pointer">Show as a table</summary>
        <div className="mt-3 max-h-64 overflow-y-auto">
          <table className="w-full max-w-sm">
            <thead>
              <tr className="text-left">
                <th className="section-label py-1.5">Day</th>
                <th className="section-label py-1.5 text-right">Visitors</th>
                <th className="section-label py-1.5 text-right">Views</th>
              </tr>
            </thead>
            <tbody>
              {[...daily].reverse().map((d) => (
                <tr key={d.day} className="border-t border-[var(--hairline)] text-[var(--cream)]">
                  <td className="py-1.5">{label(d.day, true)}</td>
                  <td className="font-tabular py-1.5 text-right">{d.visitors}</td>
                  <td className="font-tabular py-1.5 text-right">{d.views}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
