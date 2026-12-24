import { cn } from "./cn";

export type Tone = "neutral" | "accent" | "green" | "yellow" | "red";

export function Badge({ children, tone = "neutral" }: { children: React.ReactNode; tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[12.5px] font-medium",
        tone === "neutral" && "border-[var(--hairline-strong)] text-[var(--muted)]",
        tone === "accent" && "border-[color-mix(in_srgb,var(--mark)_50%,transparent)] text-[var(--accent-text)]",
        tone === "green" && "border-[color-mix(in_srgb,var(--green)_55%,transparent)] text-[var(--green)]",
        tone === "yellow" && "border-[color-mix(in_srgb,var(--yellow)_55%,transparent)] text-[var(--yellow)]",
        tone === "red" && "border-[color-mix(in_srgb,var(--red)_55%,transparent)] text-[var(--red)]"
      )}
    >
      {children}
    </span>
  );
}
