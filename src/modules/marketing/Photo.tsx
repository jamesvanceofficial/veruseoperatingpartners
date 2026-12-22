import { cn } from "@/shared/ui/cn";
import { photoEntry, type PhotoKey } from "./photos";

/** An image from photos.ts: 16:9 source, cropped to the slot around its focus, lazy unless `priority`. `sizes` should match the slot's real width. */
export function Photo({
  name,
  className,
  sizes = "(min-width: 1024px) 560px, 100vw",
  priority,
  decorative,
}: {
  name: PhotoKey;
  className?: string;
  sizes?: string;
  priority?: boolean;
  /** On a card whose title already says what it is. */
  decorative?: boolean;
}) {
  const entry = photoEntry(name);
  const [small, large] = entry.files ? [entry.files.small, entry.files.large] : ([[`/images/photography/${name}-640.webp`, 640], [`/images/photography/${name}-1200.webp`, 1200]] as const);
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={large[0]}
      srcSet={`${small[0]} ${small[1]}w, ${large[0]} ${large[1]}w`}
      sizes={sizes}
      width={1200}
      height={675}
      alt={decorative ? "" : entry.alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      style={entry.focus ? { objectPosition: entry.focus } : undefined}
      className={cn("block aspect-[4/3] w-full rounded-[20px] object-cover", className)}
    />
  );
}
