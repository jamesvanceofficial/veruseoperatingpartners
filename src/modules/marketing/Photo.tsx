import { cn } from "@/shared/ui/cn";
import { PHOTOS, type PhotoKey } from "./photos";

/** A photograph from photos.ts: 4:3 source, cropped to the slot, lazy unless `priority`. `sizes` should match the slot's real width. */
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
  const src = `/images/photography/${name}`;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`${src}-1200.webp`}
      srcSet={`${src}-640.webp 640w, ${src}-1200.webp 1200w`}
      sizes={sizes}
      width={1200}
      height={900}
      alt={decorative ? "" : PHOTOS[name].alt}
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      className={cn("block aspect-[4/3] w-full rounded-[20px] object-cover", className)}
    />
  );
}
