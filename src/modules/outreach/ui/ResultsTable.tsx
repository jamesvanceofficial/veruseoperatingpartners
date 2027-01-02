import Link from "next/link";
import { formatMoney } from "@/shared/format";
import { Table } from "@/shared/ui/Table";
import { RESULT_LABELS, type Results } from "../results";

type Row = { id: string; name: string; href?: string; campaigns?: string[]; strong?: boolean; r: Results };

const REACHED = ["people", "sent", "delivered", "replies", "unsubscribes", "optIns", "calls", "reached", "walkthroughs"];
/** What came of each list, in two tables so each fits the screen. Money is the owner's only. */
export function ResultsTable({ rows, owner }: { rows: Row[]; owner: boolean }) {
  const shown = RESULT_LABELS.filter(([k]) => k !== "money" || owner);
  const table = (label: string, part: typeof shown, campaigns: boolean) => (
    <div>
      <p className="section-label mb-2">{label}</p>
      <Table
        label={label}
        dense
        rows={rows}
        columns={[
          { key: "name", header: "List", render: (x: Row) => <span className={`inline-block min-w-[140px] [overflow-wrap:anywhere] ${x.strong ? "font-semibold" : ""}`}>{x.href ? <Link href={x.href} className="text-link">{x.name}</Link> : x.name}</span> },
          ...(campaigns ? [{ key: "campaigns", header: "Campaigns", render: (x: Row) => x.campaigns?.join(", ") || "—" }] : []),
          ...part.map(([k, text]) => ({ key: k, header: text, align: "right" as const, render: (x: Row) => (k === "money" ? (x.r.money === null ? "—" : formatMoney(x.r.money)) : x.r[k]!.toLocaleString("en-US")) })),
        ]}
      />
    </div>
  );
  return (
    <div className="flex flex-col gap-6">
      {table("Emails and calls", shown.filter(([k]) => REACHED.includes(k)), false)}
      {table("What they became", shown.filter(([k]) => !REACHED.includes(k)), true)}
    </div>
  );
}
