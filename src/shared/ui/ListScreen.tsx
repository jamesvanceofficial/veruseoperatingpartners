import Link from "next/link";
import type { Paged } from "@/shared/paging";
import { Button } from "./Button";
import { EmptyState } from "./EmptyState";
import { Input, Select } from "./FormField";
import { Pager } from "./Pager";

export type ListFilter = { name: string; label: string; /** The choice that filters nothing. */ all: string; options: { value: string; label: string }[] };
type Empty = { title: string; description?: string; actionLabel?: string; actionHref?: string };

/** Search, filters, the list and its pages: the same on every list. Filters travel in the address and are applied by the database. */
export function ListScreen({ path, params, filters = [], search = "Search by business", keep = [], paged, empty, children }: {
  path: string;
  params: Record<string, string | undefined>;
  filters?: ListFilter[];
  search?: string | null;
  /** Words in the address that aren't a filter on the form but must survive it. */
  keep?: string[];
  paged: Paged<unknown> | null;
  empty: Empty;
  children: React.ReactNode;
}) {
  const names = [...(search ? ["q"] : []), ...filters.map((f) => f.name), ...keep];
  const now = Object.fromEntries(names.map((n) => [n, params[n]]));
  const filtered = names.some((n) => now[n]);
  return (
    <>
      <form method="GET" action={path} className="flex flex-wrap items-center gap-3">
        {keep.map((n) => (now[n] ? <input key={n} type="hidden" name={n} value={now[n]} /> : null))}
        {search ? <Input type="search" name="q" aria-label={search} placeholder={search} defaultValue={now.q ?? ""} className="w-full sm:w-64" /> : null}
        {filters.map((f) => (
          <Select key={f.name} name={f.name} aria-label={f.label} defaultValue={now[f.name] ?? ""} className="max-w-full">
            <option value="">{f.all}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </Select>
        ))}
        {names.length > keep.length ? <Button type="submit" variant="secondary">Show</Button> : null}
        {filtered ? <Link href={path} className="text-link inline-flex min-h-11 items-center text-[14px]">Clear</Link> : null}
      </form>
      {!paged ? (
        <EmptyState title="This list couldn't be loaded" description="Nothing is lost. Reload the page in a minute." />
      ) : !paged.total ? (
        <EmptyState {...(filtered ? { title: "Nothing matches", description: "Try other words or clear the filters." } : empty)} />
      ) : (
        <>
          {children}
          <Pager paged={paged} path={path} params={now} />
        </>
      )}
    </>
  );
}
