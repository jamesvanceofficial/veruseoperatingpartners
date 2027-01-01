import { PER_PAGE, rangeText, type Paged } from "@/shared/paging";
import { LinkButton } from "./LinkButton";

/** Under every list: which rows these are, out of how many, and the way to the others. */
export function Pager({ paged, path, params = {}, name = "page", hash = "" }: { paged: Paged<unknown>; path: string; params?: Record<string, string | undefined>; /** The word for the page in the address, for a screen with two lists. */ name?: string; hash?: string }) {
  const last = Math.max(1, Math.ceil(paged.total / PER_PAGE));
  const href = (n: number) => {
    const kept = Object.entries({ ...params, [name]: n > 1 ? String(n) : undefined }).filter((e): e is [string, string] => Boolean(e[1]));
    return `${path}${kept.length ? `?${new URLSearchParams(kept)}` : ""}${hash}`;
  };
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-[14px] text-[var(--muted)]">{rangeText(paged)}</p>
      {last > 1 ? (
        <div className="flex flex-wrap items-center gap-2">
          {paged.page > 2 ? <LinkButton href={href(1)} variant="secondary">First</LinkButton> : null}
          {paged.page > 1 ? <LinkButton href={href(paged.page - 1)} variant="secondary">Previous</LinkButton> : null}
          {paged.page < last ? <LinkButton href={href(paged.page + 1)} variant="secondary">Next</LinkButton> : null}
          {paged.page < last - 1 ? <LinkButton href={href(last)} variant="secondary">Last</LinkButton> : null}
        </div>
      ) : null}
    </nav>
  );
}
