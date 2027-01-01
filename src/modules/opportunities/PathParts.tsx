import { cn } from "@/shared/ui/cn";
import { CLOSE_STEPS, closeMeter, closeMeterText, STEPS } from "./path";

/** How close a business is to signing, as words and a bar. */
export function CloseMeter({ step, compact }: { step: number | null; compact?: boolean }) {
  const n = closeMeter(step);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className={cn("text-[var(--text)]", compact ? "text-[13px]" : "text-[16px] font-semibold")}>{compact ? `${n} of ${CLOSE_STEPS}` : closeMeterText(step)}</p>
      <div className={cn("flex gap-1", compact ? "h-1.5 w-28" : "h-2.5 w-full max-w-[520px]")} role="img" aria-label={closeMeterText(step)}>
        {Array.from({ length: CLOSE_STEPS }, (_, i) => (
          <span key={i} className={cn("flex-1 rounded-full", i < n ? "bg-[var(--mark)]" : "bg-[var(--hairline-strong)]")} />
        ))}
      </div>
    </div>
  );
}

/** The seven steps. The current one in lime; `action` turns the others into buttons. */
export function PathBar({ step, action }: { step: number; action?: (step: number, label: string) => React.ReactNode }) {
  return (
    <ol aria-label="Where they are on the path" className="grid grid-cols-1 gap-1.5 sm:grid-cols-4 xl:grid-cols-7">
      {STEPS.map((s) => {
        const now = s.step === step;
        return (
          <li key={s.step} aria-current={now ? "step" : undefined} className={cn("flex min-h-11 min-w-0 items-center gap-2.5 rounded-[12px] border px-3 py-2 text-[14px]", now ? "border-[var(--mark)] bg-[var(--mark)] font-semibold text-[var(--ground)]" : s.step < step ? "border-[color-mix(in_srgb,var(--mark)_45%,transparent)] text-[var(--text)]" : "border-[var(--hairline)] text-[var(--muted)]")}>
            <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold", now ? "bg-[var(--ground)] text-[var(--mark)]" : s.step < step ? "bg-[color-mix(in_srgb,var(--mark)_25%,transparent)]" : "border border-[var(--hairline-strong)]")}>{s.step < step ? "✓" : s.step}</span>
            <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-3 xl:flex-col xl:items-start xl:justify-center">
              <span className="min-w-0">{s.label}</span>
              {!now && action ? action(s.step, s.label) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
