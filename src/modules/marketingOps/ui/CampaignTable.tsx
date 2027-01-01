"use client";

import Link from "next/link";
import { Fragment, useState } from "react";
import type { Counts } from "../attribution";
import { money, per, percent, statusText } from "../format";
import type { AdNameKind } from "../names";
import { RenameAd } from "./RenameAd";

/** `code`: the number or tag behind the name, which renames it. `only`: the one ad of an ad set, named beside it. */
export type Row = { key: string; kind?: AdNameKind; name: string; code?: string; unnamed?: boolean; only?: Row; status: string | null; thumbnail?: string | null; href?: string; counts: Counts; children?: Row[] };

type Column = { key: string; label: string; meta?: boolean; value: (c: Counts) => number | null; show: (n: number | null, currency: string | null) => string };
const count = (n: number | null) => (n === null ? "—" : new Intl.NumberFormat("en-US").format(n));
const COLUMNS: Column[] = [
  { key: "spend", label: "Spend", meta: true, value: (c) => c.spend, show: money },
  { key: "impressions", label: "Impressions", meta: true, value: (c) => c.impressions, show: count },
  { key: "linkClicks", label: "Link clicks", meta: true, value: (c) => c.linkClicks, show: count },
  { key: "ctr", label: "CTR (link)", meta: true, value: (c) => per(c.linkClicks, c.impressions), show: percent },
  { key: "visitors", label: "Visitors", value: (c) => c.visitors, show: count },
  { key: "leads", label: "Leads", value: (c) => c.leads, show: count },
  { key: "disqualified", label: "Not a fit", value: (c) => c.disqualified, show: count },
  { key: "qualified", label: "Qualified leads", value: (c) => c.qualified, show: count },
  { key: "metaLeads", label: "Leads per Meta", meta: true, value: (c) => c.metaLeads, show: count },
  { key: "cpl", label: "Cost per lead", meta: true, value: (c) => per(c.spend, c.leads), show: money },
  { key: "cpq", label: "Cost per qualified lead", meta: true, value: (c) => per(c.spend, c.qualified), show: money },
  { key: "finished", label: "Assessments finished", value: (c) => c.finished, show: count },
  { key: "booked", label: "Calls booked", value: (c) => c.booked, show: count },
  { key: "cpb", label: "Cost per booked call", meta: true, value: (c) => per(c.spend, c.booked), show: money },
  { key: "clients", label: "Clients", value: (c) => c.clients, show: count },
  { key: "monthly", label: "Monthly revenue", value: (c) => c.monthly, show: money },
];

/** Campaigns, opening to ad sets and ads. Every column sorts, within each level. `unattributed` always closes the table, so the columns add up to the total. */
export function CampaignTable({ rows, unattributed, total, currency, fromMeta, only, rename }: { rows: Row[]; unattributed: Counts; total: Counts; currency: string | null; fromMeta: boolean; /** Just these columns, in this order. */ only?: string[]; /** A Rename button on every row, not just where a name is missing. */ rename?: boolean }) {
  const columns = only ? only.flatMap((k) => COLUMNS.filter((c) => c.key === k)) : COLUMNS.filter((c) => fromMeta || !c.meta);
  const [open, setOpen] = useState<Set<string>>(() => new Set(rows.length === 1 ? [rows[0].key, ...(rows[0].children ?? []).map((r) => r.key)] : []));
  const [sort, setSort] = useState<{ key: string; down: boolean }>({ key: only ? only[0] : fromMeta ? "spend" : "visitors", down: true });

  const sorted = (list: Row[]): Row[] => {
    const col = columns.find((c) => c.key === sort.key);
    const sign = sort.down ? -1 : 1;
    return [...list].sort((a, b) => {
      if (!col) return (sort.key === "status" ? (a.status ?? "").localeCompare(b.status ?? "") : a.name.localeCompare(b.name)) * sign;
      const [x, y] = [col.value(a.counts), col.value(b.counts)];
      // Nothing to divide always goes last, whichever way it is sorted.
      if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
      return (x - y) * sign;
    });
  };
  const heading = (key: string, label: string, right: boolean) => (
    <th key={key} scope="col" aria-sort={sort.key === key ? (sort.down ? "descending" : "ascending") : "none"} className={`sticky top-0 z-[2] bg-[var(--raised)] px-3 align-bottom ${right ? "text-right" : "text-left"} ${key === "name" ? "ad-name-cell z-[3]!" : ""}`}>
      <button type="button" onClick={() => setSort((s) => ({ key, down: s.key === key ? !s.down : right }))} className={`min-h-11 py-2 text-[13px] font-semibold leading-tight ${right ? "text-right" : "text-left"} ${sort.key === key ? "text-[var(--mark)]" : "text-[var(--muted)] hover:text-[var(--text)]"}`}>
        {label}
        {sort.key === key ? <span aria-hidden="true">{sort.down ? " ↓" : " ↑"}</span> : null}
      </button>
    </th>
  );
  const cells = (c: Counts, skipMeta = false) =>
    columns.map((col) => (
      <td key={col.key} className="px-3 py-3 text-right tabular-nums">
        {skipMeta && col.meta ? "—" : col.show(col.value(c), currency)}
      </td>
    ));

  const nameOf = (row: Row) => (row.href ? <Link href={row.href} className="line-clamp-2 break-words underline decoration-[var(--hairline-strong)] underline-offset-4 hover:decoration-[var(--mark)]">{row.name}</Link> : <span className="line-clamp-2 break-words">{row.name}</span>);
  const change = (row: Row) => (row.kind && row.code && (rename || row.unnamed) ? <RenameAd kind={row.kind} code={row.code} name={row.unnamed ? null : row.name} /> : null);
  const code = (row: Row) => (row.unnamed && row.code ? <span className="text-[12px] font-normal text-[var(--muted)]">{row.code}</span> : null);

  const render = (list: Row[], level: number): React.ReactNode =>
    sorted(list).map((row) => {
      const expanded = open.has(row.key);
      return (
        <Fragment key={row.key}>
          <tr className="border-t border-[var(--hairline)] hover:bg-[color-mix(in_srgb,#fff_5%,transparent)]">
            <th scope="row" className="ad-name-cell px-3 py-2 text-left font-medium">
              <div className="flex min-h-11 items-center gap-2.5" style={{ paddingLeft: level * 16 }}>
                {row.children?.length ? (
                  <button
                    type="button"
                    aria-expanded={expanded}
                    aria-label={`${expanded ? "Close" : "Open"} ${row.name}`}
                    onClick={() => setOpen((s) => { const n = new Set(s); if (!n.delete(row.key)) n.add(row.key); return n; })}
                    className="grid h-11 w-8 shrink-0 place-items-center text-[var(--mark)]"
                  >
                    <span aria-hidden="true">{expanded ? "−" : "+"}</span>
                  </button>
                ) : null}
                {/* eslint-disable-next-line @next/next/no-img-element -- Meta's own short-lived address, refreshed every hour */}
                {row.thumbnail ? <img src={row.thumbnail} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" className="h-10 w-10 shrink-0 rounded-[8px] object-cover" /> : null}
                <div className="flex min-w-0 flex-col">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-2">{nameOf(row)}{change(row)}</div>
                  {code(row)}
                  {row.only ? <div className="flex min-w-0 flex-wrap items-center gap-x-2 text-[13px] font-normal text-[var(--muted)]">{nameOf(row.only)}{change(row.only)}{code(row.only)}</div> : null}
                </div>
              </div>
            </th>
            {fromMeta ? <td className="whitespace-nowrap px-3 py-3 text-[13px] text-[var(--muted)]">{statusText(row.status)}</td> : null}
            {cells(row.counts)}
          </tr>
          {expanded && row.children ? render(row.children, level + 1) : null}
        </Fragment>
      );
    });

  return (
    <div className="glass-panel max-h-[80vh] overflow-auto" tabIndex={0} role="region" aria-label="Campaigns table, scrolls sideways">
      <table className="w-full border-collapse text-[14px]">
        <thead>
          <tr>
            {heading("name", "Campaign", false)}
            {fromMeta ? heading("status", "Status", false) : null}
            {columns.map((c) => heading(c.key, c.label, true))}
          </tr>
        </thead>
        <tbody>
          {render(rows, 0)}
          <tr className="border-t border-[var(--hairline)] text-[var(--muted)]">
            <th scope="row" className="ad-name-cell px-3 py-3 text-left font-medium">
              Unattributed
            </th>
            {fromMeta ? <td /> : null}
            {cells(unattributed, true)}
          </tr>
          <tr className="border-t border-[var(--hairline-strong)] font-semibold">
            <th scope="row" className="ad-name-cell px-3 py-3 text-left">
              Total
            </th>
            {fromMeta ? <td /> : null}
            {cells(total)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
