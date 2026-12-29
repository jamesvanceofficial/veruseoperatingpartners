"use client";

import { useState } from "react";
import { cn } from "./cn";
import { sortRows, type SortValue } from "./tableSort";

export type { SortValue };
type Column = { key: string; header: React.ReactNode; align?: "left" | "right"; sortable: boolean };
type Row = { id: string; cells: React.ReactNode[]; sort: SortValue[] };

/** The browser half of <Table>: sticky header, a click (or the phone's "Sort by") to sort. Layout per screen width is .data-table in globals.css. */
export function SortableTable({ columns, rows, label, dense }: { columns: Column[]; rows: Row[]; label?: string; dense?: boolean }) {
  const [order, setOrder] = useState<{ index: number; dir: "asc" | "desc" } | null>(null);
  const shown = order ? sortRows(rows, order.index, order.dir) : rows;
  const toggle = (index: number) => setOrder((o) => (o?.index === index ? (o.dir === "asc" ? { index, dir: "desc" } : null) : { index, dir: "asc" }));
  const sortable = columns.map((c, index) => ({ ...c, index })).filter((c) => c.sortable && typeof c.header === "string");

  return (
    <div className="flex flex-col gap-3">
      {sortable.length > 1 && rows.length > 1 ? (
        <label className="flex items-center gap-3 text-[14px] text-[var(--muted)] sm:hidden">
          Sort by
          <select
            className="field-control field-select flex-1 px-3 py-2"
            value={order ? `${order.index}:${order.dir}` : ""}
            onChange={(e) => {
              const [i, dir] = e.target.value.split(":");
              setOrder(e.target.value ? { index: Number(i), dir: dir as "asc" | "desc" } : null);
            }}
          >
            <option value="">Usual order</option>
            {sortable.flatMap((c) => [
              <option key={`${c.key}-asc`} value={`${c.index}:asc`}>{`${c.header}, low to high`}</option>,
              <option key={`${c.key}-desc`} value={`${c.index}:desc`}>{`${c.header}, high to low`}</option>,
            ])}
          </select>
        </label>
      ) : null}
      <div className={cn("glass-panel data-table-wrap", dense && "data-table-dense")} tabIndex={-1}>
        <table className="data-table" aria-label={label}>
          <thead>
            <tr>
              {columns.map((c, i) => (
                <th key={c.key} scope="col" className={cn("section-label", c.align === "right" ? "text-right" : "text-left")} aria-sort={order?.index === i ? (order.dir === "asc" ? "ascending" : "descending") : undefined}>
                  {c.sortable ? (
                    <button type="button" className="data-table-sort" onClick={() => toggle(i)}>
                      {c.header}
                      <span aria-hidden="true" className={order?.index === i ? "text-[var(--accent-text)]" : "opacity-40"}>
                        {order?.index === i ? (order.dir === "asc" ? "↑" : "↓") : "↕"}
                      </span>
                    </button>
                  ) : (
                    c.header
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={row.id}>
                {columns.map((c, i) => (
                  <td key={c.key} data-label={typeof c.header === "string" ? c.header : undefined} className={c.align === "right" ? "text-right tabular-nums" : "text-left"}>
                    {row.cells[i]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
