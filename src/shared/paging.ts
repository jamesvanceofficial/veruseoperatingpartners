// Every list in COMPASS loads a page at a time from the database, which also
// does the searching, the filtering and the counting (Stage 70).

export const PER_PAGE = 50;
export type Paged<T> = { rows: T[]; total: number; page: number };

/** The page named in the address; anything else is the first. */
export const pageNumber = (v: string | string[] | undefined): number => {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 && n < 1_000_000 ? n : 1;
};

/** What someone typed, made safe for an ilike filter: these signs mean something in the filter's own language. */
export const searchWords = (q: string | undefined | null): string => (q ?? "").replace(/[,()"\\%*:_]/g, " ").replace(/\s+/g, " ").trim().toLowerCase().slice(0, 80);

type Answer = { data: unknown; error: { code?: string; message?: string } | null; count?: number | null };
type Query = PromiseLike<Answer> & { range: (from: number, to: number) => PromiseLike<Answer> };

/**
 * One page with the true total. `build` makes the query afresh, with { count: "exact" } and an order.
 * No page number: every row there is. A page past the end falls back to the first.
 */
export async function readPage<T>(build: () => unknown, page?: number): Promise<Paged<T>> {
  const query = build() as Query;
  const { data, error, count } = await (page === undefined ? query : query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1));
  if (error?.code === "PGRST103" && page && page > 1) return readPage(build, 1);
  if (error) throw error;
  const rows = (data ?? []) as T[];
  if (page && page > 1 && !rows.length) return readPage(build, 1);
  return { rows, total: count ?? rows.length, page: page ?? 1 };
}

/** The same page with its rows turned into something else. */
export const mapPage = <A, B>(p: Paged<A>, rows: B[]): Paged<B> => ({ rows, total: p.total, page: p.page });

/** "1 to 50 of 3,412" */
export function rangeText(p: Pick<Paged<unknown>, "total" | "page"> & { rows: unknown[] }): string {
  if (!p.total) return "0 of 0";
  const from = (p.page - 1) * PER_PAGE + 1;
  return `${from.toLocaleString("en-US")} to ${(from + p.rows.length - 1).toLocaleString("en-US")} of ${p.total.toLocaleString("en-US")}`;
}

/** A count read without its rows. */
export async function countOf(query: PromiseLike<{ count: number | null; error: unknown }>): Promise<number> {
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

export type ListParams = Record<string, string | undefined>;
/** The address's words, one value each. */
export async function listParams(searchParams: Promise<Record<string, string | string[] | undefined>>): Promise<ListParams> {
  return Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}
/** A list that fails to load says so on the screen and keeps the rest of the page standing. */
export async function loadList<T>(name: string, get: () => Promise<Paged<T>>): Promise<Paged<T> | null> {
  try {
    return await get();
  } catch (err) {
    console.error(`[list] ${name} not loaded:`, (err as { message?: string })?.message ?? "unknown error");
    return null;
  }
}
