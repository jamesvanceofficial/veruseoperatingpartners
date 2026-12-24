"use client";

import { useRouter } from "next/navigation";

export type Filter = { name: string; label: string; all: string; value: string; options: { value: string; label: string }[] };

/** Dropdowns that apply as soon as one is picked. `clears`: choosing a campaign drops the ad chosen under another. */
export function AutoSubmitFilters({ path, keep, filters, clears = {} }: { path: string; keep: Record<string, string>; filters: Filter[]; clears?: Record<string, string> }) {
  const router = useRouter();
  function pick(name: string, value: string) {
    const all: Record<string, string> = { ...keep, ...Object.fromEntries(filters.map((f) => [f.name, f.value])), [name]: value };
    if (clears[name]) all[clears[name]] = "";
    router.push(`${path}?${new URLSearchParams(Object.entries(all).filter(([, v]) => v))}`);
  }
  return (
    <div className="flex flex-wrap gap-4">
      {filters.map((f) => (
        <label key={f.name} className="flex w-full flex-col gap-1.5 text-[13.5px] font-medium sm:w-72">
          {f.label}
          <select value={f.value} onChange={(e) => pick(f.name, e.target.value)} className="field-control field-select min-h-11 px-3 py-2 text-[15px]">
            <option value="">{f.all}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ))}
    </div>
  );
}
