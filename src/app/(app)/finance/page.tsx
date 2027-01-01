import Link from "next/link";
import { PageShell } from "@/shared/ui/PageShell";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";
import { one, openFinance } from "@/modules/finance/load";
import { changeIn, lastMonths, monthLabel, monthTotals, receivedSplit, splitRecurring, type Cell } from "@/modules/finance/rules";
import type { Finance } from "@/modules/finance/data";
import { MonthsChart } from "@/modules/finance/ui/MonthsChart";
import { Block, money, NotLoaded, percent, Tabs, ThreeWaySplit } from "@/modules/finance/ui/parts";

/** What the figures don't know yet, said once and plainly. */
function Missing({ f }: { f: Finance }) {
  const parts = [
    !f.costs.length ? <span key="bills">No bills are entered yet, so costs are only what Stripe and Facebook report and profit looks higher than it is. <Link href="/finance/costs" className="text-link">Add your regular bills</Link>.</span> : null,
    !f.metaConnected ? <span key="meta">Meta key not saved, so Facebook ad spend is missing. <Link href="/settings/integrations" className="text-link">Save it in Integrations</Link>.</span> : null,
    !f.lastSyncAt ? <span key="sync">Stripe has not been read yet.</span> : null,
  ].filter(Boolean);
  if (!parts.length) return null;
  return <div className="flex flex-col gap-1.5 rounded-[14px] border border-[color-mix(in_srgb,var(--yellow)_45%,transparent)] px-5 py-4 text-[14px] leading-relaxed text-[var(--text)]">{parts}</div>;
}

export default async function FinanceOverviewPage({ searchParams }: { searchParams: Promise<{ line?: string | string[] }> }) {
  const f = await openFinance();
  if (!f) return <PageShell title="Finance"><NotLoaded /></PageShell>;
  const chosen = one((await searchParams).line);
  const line = f.lines.find((l) => l.id === chosen) ?? null;
  const lineId = line?.id ?? null;
  const months = lastMonths(f.today, 12);
  const [previous, current] = months.slice(-2);
  const rows = months.map((month) => ({ id: month, month, ...monthTotals(f.entries, month, lineId), ...changeIn(f.recurring, month, lineId) }));
  const both = [...f.lines.map((l) => ({ id: l.id, name: l.name, lineId: l.id as string | null })), { id: "all", name: "Total", lineId: null }].map((r) => ({ ...r, now: monthTotals(f.entries, current, r.lineId), before: monthTotals(f.entries, previous, r.lineId) }));
  const what = line?.name ?? "Everything";

  const bothCsv: Cell[][] = [["Business line", ...[current, previous].flatMap((m) => ["received", "costs", "profit", "margin %"].map((c) => `${monthLabel(m)} ${c}`))], ...both.map((r) => [r.name, ...[r.now, r.before].flatMap((t) => [t.received, t.costs, t.profit, t.margin])])];
  const monthsCsv: Cell[][] = [["Month", "Received", "Costs", "Profit", "Margin %", "New subscriptions", "Cancelled", "Net change"], ...rows.map((r) => [r.month, r.received, r.costs, r.profit, r.margin, r.started, r.cancelled, r.net])];

  return (
    <PageShell title="Finance" subtitle="Money in, costs and profit. Every month runs on Eastern time.">
      <p className="-mt-3 text-[14px] text-[var(--muted)]">Stripe last read: {f.lastSyncAt ? <LocalTime value={f.lastSyncAt} /> : "never"}</p>
      <Missing f={f} />

      <Block title="This month and last month" note={`${monthLabel(current)} is still running: it holds what has come in and come due so far.`} csv={{ name: "finance-this-and-last-month", rows: bothCsv }}>
        <Table
          label="This month and last month by business line"
          dense
          rows={both}
          columns={[
            { key: "name", header: "Business line", render: (r) => (r.lineId ? r.name : <strong className="font-semibold">{r.name}</strong>) },
            ...([["now", current], ["before", previous]] as const).flatMap(([key, month]) => {
              const label = monthLabel(month, "short").slice(0, 3);
              return [
                { key: `${key}-in`, header: `${label} received`, align: "right" as const, render: (r: (typeof both)[number]) => money(r[key].received) },
                { key: `${key}-cost`, header: `${label} costs`, align: "right" as const, render: (r: (typeof both)[number]) => money(r[key].costs) },
                { key: `${key}-profit`, header: `${label} profit`, align: "right" as const, render: (r: (typeof both)[number]) => <span className={r[key].profit < 0 ? "text-[var(--red)]" : "font-semibold"}>{money(r[key].profit)}</span> },
                { key: `${key}-margin`, header: `${label} margin`, align: "right" as const, render: (r: (typeof both)[number]) => percent(r[key].margin) },
              ];
            }),
          ]}
        />
      </Block>

      <Tabs label="Business line" tabs={[{ href: "/finance", label: "Everything", active: !line }, ...f.lines.map((l) => ({ href: `/finance?line=${l.id}`, label: l.name, active: l.id === lineId }))]} />

      <Block title={`Recurring revenue: ${what}`} note="Three separate numbers. A trial is never counted as money until it pays.">
        <ThreeWaySplit split={splitRecurring(f.recurring, lineId)} href={`/finance/clients${lineId ? `?tab=${lineId}` : ""}`} />
      </Block>

      <Block title={`Monthly money and one-time money: ${what}`} note="Monthly is subscriptions and clients who pay every month. One-time and plan money is build payments, deposits and single jobs, so it never makes the monthly number look bigger.">
        <Table
          label="Monthly money and one-time money"
          dense
          rows={[current, previous].map((month) => ({ id: month, ...receivedSplit(f.entries, month, lineId) }))}
          columns={[
            { key: "month", header: "Month", render: (r) => monthLabel(r.id) },
            { key: "monthly", header: "Monthly", align: "right", render: (r) => money(r.monthly) },
            { key: "other", header: "One-time and plans", align: "right", render: (r) => money(r.other) },
          ]}
        />
      </Block>

      <Block title={`The last 12 months: ${what}`} csv={{ name: `finance-12-months-${what.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, rows: monthsCsv }}>
        <MonthsChart months={rows.map(({ month, received, costs, profit, margin }) => ({ month, received, costs, profit, margin }))} />
        <Table
          label={`The last 12 months, ${what}`}
          dense
          rows={[...rows].reverse()}
          columns={[
            { key: "month", header: "Month", sort: (r) => r.month, render: (r) => monthLabel(r.month) },
            { key: "received", header: "Received", align: "right", sort: (r) => r.received, render: (r) => money(r.received) },
            { key: "costs", header: "Costs", align: "right", sort: (r) => r.costs, render: (r) => money(r.costs) },
            { key: "profit", header: "Profit", align: "right", sort: (r) => r.profit, render: (r) => <span className={r.profit < 0 ? "text-[var(--red)]" : "font-semibold"}>{money(r.profit)}</span> },
            { key: "margin", header: "Margin", align: "right", sort: (r) => r.margin, render: (r) => percent(r.margin) },
            { key: "started", header: "New subscriptions", align: "right", sort: (r) => r.started, render: (r) => r.started },
            { key: "cancelled", header: "Cancelled", align: "right", sort: (r) => r.cancelled, render: (r) => r.cancelled },
            { key: "net", header: "Net change", align: "right", sort: (r) => r.net, render: (r) => (r.net > 0 ? `+${r.net}` : r.net) },
          ]}
        />
        <details className="text-[14px] text-[var(--muted)]">
          <summary className="focus-ring min-h-11 cursor-pointer rounded-[8px] py-2.5">How this is counted</summary>
          <ul className="flex max-w-[90ch] list-disc flex-col gap-1.5 pl-5 leading-relaxed">
            <li>Received is every payment in Stripe, less refunds and disputes, plus build payments, monthly clients and one-off revenue marked received outside Stripe. A build payment that Stripe already holds counts once.</li>
            <li>Costs are the bills you entered, on the day each comes due, plus Stripe&apos;s fees and Facebook ad spend.</li>
            <li>Stripe&apos;s own account fees aren&apos;t tied to a customer, so they count under {f.clientsLine.name}.</li>
            <li>New subscriptions include ones that start with a trial.</li>
          </ul>
        </details>
      </Block>
    </PageShell>
  );
}
