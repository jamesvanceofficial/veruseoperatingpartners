import { cn } from "@/shared/ui/cn";

/** The rounded browser-style frame: a title bar with a small accent dot and a mono label, plus an optional note and control on the right. */
export function BrowserFrame({
  label,
  note,
  control,
  className,
  children,
}: {
  label: string;
  note?: string;
  control?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <figure className={cn("overflow-hidden rounded-[20px] border border-[var(--hairline-strong)] bg-[var(--raised)]", className)}>
      <figcaption className="flex min-h-[41px] items-center gap-2.5 border-b border-[var(--hairline)] bg-[var(--raised)] px-4 py-1.5">
        <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent)]" aria-hidden="true" />
        <span className="flex min-w-0 flex-1 flex-col gap-x-4 gap-y-0.5 py-1 sm:flex-row sm:items-center sm:justify-between">
          <span className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--muted-dark)]">{label}</span>
          {note ? <span className="text-[12.5px] leading-snug text-[var(--muted-dark)]">{note}</span> : null}
        </span>
        {control}
      </figcaption>
      {children}
    </figure>
  );
}

/** A screenshot in the browser frame. */
export function BrowserShot({
  src,
  alt,
  label,
  width,
  height,
  priority,
  className,
  imgClassName,
}: {
  src: string;
  alt: string;
  label: string;
  width: number;
  height: number;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
}) {
  return (
    <BrowserFrame label={label} className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={priority ? "eager" : "lazy"}
        decoding="async"
        className={cn("block h-auto w-full", imgClassName)}
      />
    </BrowserFrame>
  );
}
