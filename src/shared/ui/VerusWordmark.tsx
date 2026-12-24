import { cn } from "./cn";
import { CompassMark } from "./CompassMark";

const SIZES = {
  sm: ["h-7 w-7", "text-[15px]"],
  md: ["h-7 w-7", "text-[15px]"],
  lg: ["h-10 w-10", "text-[20px]"],
  cover: ["h-16 w-16", "text-[34px]"],
} as const;

/** The one brand mark, public site and COMPASS alike: the compass rose and the name. */
export function VerusWordmark({ size = "md", className }: { size?: keyof typeof SIZES; className?: string }) {
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <CompassMark className={cn("verus-mark", SIZES[size][0])} />
      <span className={cn("font-bold tracking-[0.14em] text-[var(--text)]", SIZES[size][1])}>VERUS</span>
    </span>
  );
}
