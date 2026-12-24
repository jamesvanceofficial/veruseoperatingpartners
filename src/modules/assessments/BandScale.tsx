import { cn } from "@/shared/ui/cn";
import type { Band } from "./types";

/** The real five-band scale visual from the client report, extracted so the marketing site can show exactly what a client sees, against sample data. */
export function BandScale({ score, bands }: { score: number; bands: Band[] }) {
  return (
    <div className="cr-avoid-break flex flex-col gap-2">
      <p className="section-label">The five-band scale</p>
      <div className="flex h-8 w-full overflow-hidden rounded-[var(--radius-sm)] border border-[var(--hairline-strong)]">
        {bands.map((b) => {
          const width = b.max_score - b.min_score + 1;
          const active = score >= b.min_score && score <= b.max_score;
          return (
            <div
              key={b.id}
              className={cn(
                "flex items-center justify-center border-r border-[var(--hairline)] last:border-r-0",
                active ? "bg-[var(--mark)]" : "bg-[var(--hairline)]"
              )}
              style={{ width: `${width}%` }}
            />
          );
        })}
      </div>
      <div className="hidden w-full text-[12px] text-[var(--muted)] sm:flex">
        {bands.map((b) => {
          const width = b.max_score - b.min_score + 1;
          const active = score >= b.min_score && score <= b.max_score;
          return (
            <div key={b.id} className={cn("px-0.5 text-center leading-tight", active && "font-semibold cr-tone-accent")} style={{ width: `${width}%` }}>
              {b.label}
              <br />
              {b.min_score}-{b.max_score}
            </div>
          );
        })}
      </div>
      {/* Too narrow for labels under the bar: the same five bands as a list. */}
      <ul className="flex flex-col gap-1 text-[13px] text-[var(--muted)] sm:hidden">
        {bands.map((b) => (
          <li key={b.id} className={cn("flex justify-between gap-3", score >= b.min_score && score <= b.max_score && "font-semibold cr-tone-accent")}>
            <span>{b.label}</span>
            <span className="tabular-nums">
              {b.min_score}-{b.max_score}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
