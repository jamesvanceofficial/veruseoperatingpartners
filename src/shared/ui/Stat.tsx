import Link from "next/link";
import { Card } from "./Card";
import { cn } from "./cn";
import type { Tone } from "./Badge";

const VALUE_TONE: Record<Tone, string> = {
  neutral: "text-[var(--text)]",
  accent: "text-[var(--accent-text)]",
  green: "text-[var(--green)]",
  yellow: "text-[var(--yellow)]",
  red: "text-[var(--red)]",
};

/** One figure with a short plain label. `href` makes the number itself open the screen behind it; `info` sits behind "How this is counted". */
export function Stat({ label, value, hint, tone = "neutral", href, info }: { label: string; value: React.ReactNode; hint?: React.ReactNode; tone?: Tone; href?: string; info?: React.ReactNode }) {
  const figure = <span className={cn("break-words font-bold tracking-[-0.03em] tabular-nums", typeof value === "string" && value.length > 12 ? "text-[20px] leading-tight" : "text-[28px] leading-none", VALUE_TONE[tone])}>{value}</span>;
  const body = (
    <>
      <span className="text-[14px] text-[var(--muted)]">{label}</span>
      {figure}
      {hint ? <span className="text-[13px] leading-snug text-[var(--muted)]">{hint}</span> : null}
    </>
  );
  return (
    <Card className={cn("flex min-w-0 flex-col p-4! sm:p-5!", href && "transition-colors hover:border-[var(--hairline-strong)]!")}>
      {href ? (
        <Link href={href} className="focus-ring flex flex-col gap-2 rounded-[8px]">
          {body}
        </Link>
      ) : (
        <div className="flex flex-col gap-2">{body}</div>
      )}
      {info ? (
        <details className="group mt-auto pt-2">
          <summary className="focus-ring flex min-h-9 cursor-pointer list-none items-center gap-1.5 rounded-[8px] text-[13px] text-[var(--muted)] hover:text-[var(--text)] max-lg:min-h-11 [&::-webkit-details-marker]:hidden">
            <span aria-hidden="true" className="flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border border-current text-[12px] font-bold">
              i
            </span>
            How this is counted
          </summary>
          <p className="pb-1 text-[13px] leading-relaxed text-[var(--muted)]">{info}</p>
        </details>
      ) : null}
    </Card>
  );
}
