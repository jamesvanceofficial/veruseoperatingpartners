import { cn } from "./cn";

// Deliberately NOT "use client": pure string-building, called by LinkButton
// during server rendering as well as by Button in the browser.
export type ButtonVariant = "primary" | "secondary" | "ghost";

/** The look itself (pill, sizes, colours) is .btn / .btn-<variant> in globals.css, one set for the public site and COMPASS. */
export function buttonClassName({
  variant = "secondary",
  disabled,
  className,
}: {
  variant?: ButtonVariant;
  disabled?: boolean;
  className?: string;
}): string {
  return cn(
    "btn",
    `btn-${variant}`,
    "inline-flex items-center justify-center gap-2 whitespace-nowrap",
    variant === "ghost" && "text-[var(--muted)] hover:text-[var(--text)]",
    disabled && "cursor-not-allowed opacity-50",
    className
  );
}
