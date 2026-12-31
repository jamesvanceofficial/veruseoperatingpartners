import Link from "next/link";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { PageShell } from "@/shared/ui/PageShell";
import { Table } from "@/shared/ui/Table";
import { formatDate } from "@/shared/format";
import { one, openFinance } from "@/modules/finance/load";
import type { Finance } from "@/modules/finance/data";
import { CATEGORY_LABELS, COMMON_BILLS, COST_CATEGORIES, costEntries, lastMonths, monthLabel, monthOf, REPEAT_LABELS, round2, type Cell, type Cost, type CostCategory } from "@/modules/finance/rules";
import { CampaignLine, DismissBill, RemoveButton } from "@/modules/finance/ui/controls";
import { FinanceForm, type Field } from "@/modules/finance/ui/FinanceForm";
import { Block, money, NotLoaded } from "@/modules/finance/ui/parts";

const sum = (rows: { amount: number }[]) => round2(rows.reduce((n, r) => n + r.amount, 0));

/** By category and line for this and last month: everything, however it got here. */
function Summary({ f }: { f: Finance }) {
  const [previous, current] = lastMonths(f.today, 2);
  const costs = f.entries.filter((e) => e.kind === "cost");
  const rows = f.lines.flatMap((l) =>
    COST_CATEGORIES.map((c) => {
      const mine = costs.filter((e) => e.lineId === l.id && e.category === c);
      return { id: `${l.id}-${c}`, line: l.name, category: CATEGORY_LABELS[c], now: sum(mine.filter((e) => monthOf(e.day) === current)), before: sum(mine.filter((e) => monthOf(e.day) === previous)), total: sum(mine) };
    }).filter((r) => r.total)
  );
  if (!rows.length) return null;
  const csv: Cell[][] = [["Business line", "Category", monthLabel(current), monthLabel(previous), "To date"], ...rows.map((r) => [r.line, r.category, r.now, r.before, r.total])];
  return (
    <Block title="What it all costs" note="Your bills, Stripe's fees and Facebook ads together. A bill counts from the day it comes due." csv={{ name: "finance-costs-by-category", rows: csv }}>
      <Table
        label="Costs by category"
        rows={rows}
        columns={[
          { key: "line", header: "Business line", sort: (r) => r.line },
          { key: "category", header: "Category", sort: (r) => r.category },
          { key: "now", header: monthLabel(current), align: "right", sort: (r) => r.now, render: (r) => money(r.now) },
          { key: "before", header: monthLabel(previous), align: "right", sort: (r) => r.before, render: (r) => money(r.before) },
          { key: "total", header: "To date", align: "right", sort: (r) => r.total, render: (r) => money(r.total) },
        ]}
      />
    </Block>
  );
}

function Bills({ f, edit, add }: { f: Finance; edit: string; add: string }) {
  const editing = f.costs.find((c) => c.id === edit) ?? null;
  const known = new Set(f.costs.map((c) => c.name.toLowerCase()));
  const suggestions = COMMON_BILLS.filter((b) => !f.dismissed.has(b.key) && !known.has(b.name.toLowerCase()));
  const start = COMMON_BILLS.find((b) => b.key === add) ?? null;
  const orgs = [...f.names.orgs].sort((a, b) => a[1].localeCompare(b[1]));
  const lineName = (id: string) => f.lines.find((l) => l.id === id)?.name ?? "—";
  const toDate = (c: Cost) => sum(costEntries([c], f.today));
  const rows = [...f.costs].sort((a, b) => a.name.localeCompare(b.name));
  const csv: Cell[][] = [["Name", "Category", "Amount", "How often", "Start", "End", "Business line", "Client", "To date", "Notes"], ...rows.map((c): Cell[] => [c.name, CATEGORY_LABELS[c.category], c.amount, REPEAT_LABELS[c.repeats], c.start_date, c.end_date, lineName(c.line_id), c.org_id ? (f.names.orgs.get(c.org_id) ?? null) : null, toDate(c), c.notes])];
  const fields: Field[] = [
    { name: "name", label: "Name", required: true, value: editing?.name ?? start?.name },
    { name: "category", label: "Category", type: "select", required: true, options: COST_CATEGORIES.map((c: CostCategory) => ({ value: c, label: CATEGORY_LABELS[c] })), value: editing?.category ?? start?.category ?? "software_hosting" },
    { name: "amount", label: "Amount", type: "number", required: true, value: editing?.amount },
    { name: "repeats", label: "How often", type: "select", required: true, options: Object.entries(REPEAT_LABELS).map(([value, label]) => ({ value, label })), value: editing?.repeats ?? "monthly" },
    { name: "start_date", label: "First paid on", type: "date", required: true, value: editing?.start_date, hint: "It repeats on this day." },
    { name: "end_date", label: "Last day (optional)", type: "date", value: editing?.end_date, hint: "Leave it empty while you still pay it." },
    { name: "line_id", label: "Business line", type: "select", required: true, options: f.lines.map((l) => ({ value: l.id, label: l.name })), value: editing?.line_id ?? f.clientsLine.id },
    { name: "org_id", label: "For one client (optional)", type: "select", options: [{ value: "", label: "No client" }, ...orgs.map(([value, label]) => ({ value, label }))], value: editing?.org_id },
    { name: "notes", label: "Notes", type: "notes", value: editing?.notes },
  ];
  return (
    <>
      {suggestions.length ? (
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-[17px] font-semibold text-[var(--text)]">Add your regular bills</h2>
            <p className="text-[14px] text-[var(--muted)]">Profit is only right once these are in. Fill in the ones you pay and dismiss the rest.</p>
          </div>
          <ul className="grid grid-cols-1 gap-x-8 lg:grid-cols-2">
            {suggestions.map((b) => (
              <li key={b.key} className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--hairline)] py-2">
                <span className="text-[14px] text-[var(--text)]">{b.name}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <LinkButton href={`/finance/costs?add=${b.key}#cost-form`}>Fill in</LinkButton>
                  <DismissBill billKey={b.key} name={b.name} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <Block title="Your bills" csv={rows.length ? { name: "finance-bills", rows: csv } : undefined}>
        {rows.length ? (
          <Table
            label="Your bills"
            dense
            rows={rows}
            columns={[
              { key: "name", header: "Name", sort: (c) => c.name, render: (c) => <span>{c.name}{c.notes ? <span className="block text-[13px] text-[var(--muted)]">{c.notes}</span> : null}</span> },
              { key: "category", header: "Category", sort: (c) => CATEGORY_LABELS[c.category], render: (c) => CATEGORY_LABELS[c.category] },
              { key: "amount", header: "Amount", align: "right", sort: (c) => c.amount, render: (c) => money(c.amount) },
              { key: "repeats", header: "How often", sort: (c) => c.repeats, render: (c) => REPEAT_LABELS[c.repeats] },
              { key: "start", header: "Start", sort: (c) => c.start_date, render: (c) => formatDate(c.start_date) },
              { key: "end", header: "End", sort: (c) => c.end_date, render: (c) => formatDate(c.end_date) },
              { key: "line", header: "Business line", sort: (c) => lineName(c.line_id), render: (c) => lineName(c.line_id) },
              { key: "org", header: "Client", sort: (c) => f.names.orgs.get(c.org_id ?? "") ?? null, render: (c) => (c.org_id ? <Link href={`/organizations/${c.org_id}`} className="text-link">{f.names.orgs.get(c.org_id)}</Link> : "—") },
              { key: "total", header: "To date", align: "right", sort: toDate, render: (c) => money(toDate(c)) },
              { key: "do", header: "", render: (c) => <span className="flex items-center gap-4"><Link href={`/finance/costs?edit=${c.id}#cost-form`} className="text-link">Edit</Link><RemoveButton kind="costs" id={c.id} what={`"${c.name}"`} /></span> },
            ]}
          />
        ) : (
          <p className="text-[14px] text-[var(--muted)]">None entered yet.</p>
        )}
        <div id="cost-form" className="scroll-mt-24">
          <FinanceForm key={editing?.id ?? start?.key ?? "new"} kind="costs" id={editing?.id} title={editing ? `Edit ${editing.name}` : "Add a cost"} submit={editing ? "Save changes" : "Add cost"} fields={fields} backTo={editing || start ? "/finance/costs" : undefined} />
        </div>
      </Block>
    </>
  );
}

function Automatic({ f }: { f: Finance }) {
  const fees = f.stripe.filter((r) => r.fee);
  const rows = f.lines.map((l) => ({ id: l.id, name: l.name, fees: round2(fees.filter((r) => r.line_id === l.id).reduce((n, r) => n + r.fee, 0)) }));
  const csv: Cell[][] = [["Business line", "Stripe fees to date"], ...rows.map((r) => [r.name, r.fees])];
  return (
    <>
      <Block title="Stripe fees" note="Filled in by the hourly Stripe sync. Nothing to enter." csv={{ name: "finance-stripe-fees", rows: csv }}>
        <Table label="Stripe fees" rows={rows} columns={[{ key: "name", header: "Business line" }, { key: "fees", header: "To date", align: "right", sort: (r) => r.fees, render: (r) => money(r.fees) }]} />
      </Block>
      <Block id="ads" title="Facebook ads" note={f.metaConnected ? "Filled in by the hourly ads sync, for the campaigns ticked in Settings. Choose which business line each one is for." : undefined}>
        {!f.metaConnected ? (
          <Card className="flex flex-wrap items-center justify-between gap-4">
            <p className="text-[14px] text-[var(--text)]">Meta key not saved</p>
            <LinkButton href="/settings/integrations">Open Integrations</LinkButton>
          </Card>
        ) : f.campaigns.length ? (
          <Table
            label="Facebook ad spend"
            rows={f.campaigns}
            columns={[
              { key: "name", header: "Campaign", sort: (c) => c.name, render: (c) => c.name },
              { key: "spend", header: "Spent to date", align: "right", sort: (c) => c.spend, render: (c) => money(round2(c.spend)) },
              { key: "line", header: "Business line", render: (c) => <CampaignLine id={c.id} name={c.name} lineId={c.line_id ?? f.clientsLine.id} lines={f.lines.map((l) => ({ value: l.id, label: l.name }))} /> },
            ]}
          />
        ) : (
          <p className="text-[14px] text-[var(--muted)]">No campaign is ticked in <Link href="/settings#marketing" className="text-link">Settings</Link> yet.</p>
        )}
      </Block>
    </>
  );
}

export default async function FinanceCostsPage({ searchParams }: { searchParams: Promise<{ edit?: string | string[]; add?: string | string[] }> }) {
  const f = await openFinance();
  if (!f) return <PageShell title="Costs"><NotLoaded /></PageShell>;
  const params = await searchParams;
  return (
    <PageShell title="Costs" subtitle="What VERUS pays, by business line.">
      <Bills f={f} edit={one(params.edit)} add={one(params.add)} />
      <Summary f={f} />
      <Automatic f={f} />
    </PageShell>
  );
}
