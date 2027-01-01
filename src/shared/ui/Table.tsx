import { Fragment } from "react";
import { SortableTable, type SortValue } from "./SortableTable";

export type TableColumn<T> = {
  key: string;
  header: React.ReactNode;
  align?: "left" | "right";
  render?: (row: T) => React.ReactNode;
  /** What clicking the header sorts by. Leave it out for a column that has no order (a control, a link). */
  sort?: (row: T) => SortValue;
};

/**
 * Every list in COMPASS. Works from a Server Component: the cells and their
 * sort values are worked out here, and only the finished pieces go to the
 * browser, where the header sorts them.
 */
export function Table<T extends { id: string }>({ columns, rows, label, dense, partial }: { columns: TableColumn<T>[]; rows: T[]; label?: string; /** For a list with many columns. */ dense?: boolean; /** One page of a longer list: the database keeps its order, since sorting one page would pass for sorting all. */ partial?: boolean }) {
  return (
    <SortableTable
      label={label}
      dense={dense}
      columns={columns.map((c) => ({ key: c.key, header: c.header, align: c.align, sortable: !partial && (Boolean(c.sort) || !c.render) }))}
      rows={rows.map((row) => ({
        id: row.id,
        cells: columns.map((c) => <Fragment key={c.key}>{c.render ? c.render(row) : String((row as Record<string, unknown>)[c.key] ?? "")}</Fragment>),
        sort: columns.map((c) => (c.sort ? c.sort(row) : c.render ? null : ((row as Record<string, unknown>)[c.key] as SortValue))),
      }))}
    />
  );
}
