import Link from "next/link";
import { formatMoney } from "@/shared/format";
import { Table } from "@/shared/ui/Table";
import { RESULT_LABELS, type Results } from "../results";

type Row = { id: string; name: string; href?: string; campaigns?: string[]; strong?: boolean; r: Results };

/** What came of each list. Money is the owner's only. */
export function ResultsTable({ rows, owner }: { rows: Row[]; owner: boolean }) {
  const shown = RESULT_LABELS.filter(([k]) => k !== "money" || owner);
  return (
    <Table
      label="Results by list"
      dense
      rows={rows}
      columns={[
        { key: "name", header: "List", render: (x: Row) => <span className={`[overflow-wrap:anywhere] ${x.strong ? "font-semibold" : ""}`}>{x.href ? <Link href={x.href} className="text-link">{x.name}</Link> : x.name}</span> },
        { key: "campaigns", header: "Campaigns", render: (x: Row) => x.campaigns?.join(", ") || "—" },
        ...shown.map(([k, label]) => ({ key: k, header: label, align: "right" as const, render: (x: Row) => (k === "money" ? (x.r.money === null ? "—" : formatMoney(x.r.money)) : x.r[k]!.toLocaleString("en-US")) })),
      ]}
    />
  );
}
