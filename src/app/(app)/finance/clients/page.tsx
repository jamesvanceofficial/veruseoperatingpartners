import Link from "next/link";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { Table } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { formatDate } from "@/shared/format";
import { one, openFinance } from "@/modules/finance/load";
import type { Finance } from "@/modules/finance/data";
import { clientRows, dueMonths, monthLabel, round2, splitRecurring, STATE_LABELS, type Cell, type Line, type Recurring } from "@/modules/finance/rules";
import { MonthMark, RemoveButton } from "@/modules/finance/ui/controls";
import { FinanceForm, type Field } from "@/modules/finance/ui/FinanceForm";
import { Block, money, NotLoaded, StateBadge, Tabs, ThreeWaySplit } from "@/modules/finance/ui/parts";

const orgOptions = (f: Finance, none?: string) => [...(none ? [{ value: "", label: none }] : [{ value: "", label: "Choose a business" }]), ...[...f.names.orgs].sort((a, b) => a[1].localeCompare(b[1])).map(([value, label]) => ({ value, label }))];
const lineOptions = (f: Finance) => f.lines.map((l) => ({ value: l.id, label: l.name }));

function Clients({ f, line }: { f: Finance; line: Line }) {
  const rows = clientRows(f, line.id);
  const csv: Cell[][] = [["Business", "A month", "Paying since", "Next payment", "Total paid", "Status", "How they pay", "Costs", "Profit"], ...rows.map((r): Cell[] => [r.name, r.monthly, r.since, r.next, r.total, r.state ? STATE_LABELS[r.state] : "One-off work", r.methods.join(", "), r.costs, r.profit])];
  return (
    <Block title="Clients" note="One row for each business that has paid, or has a subscription. Profit is what they paid less the costs assigned to them and Stripe's fees on their payments." csv={{ name: "finance-clients", rows: csv }}>
      {rows.length ? (
        <Table
          label="Clients"
          dense
          rows={rows}
          columns={[
            { key: "name", header: "Business", sort: (r) => r.name, render: (r) => (r.orgId ? <Link href={`/organizations/${r.orgId}`} className="text-link font-semibold">{r.name}</Link> : <span>{r.name}<span className="block text-[13px] text-[var(--muted)]">Not linked to a business. <Link href="/subscriptions/stripe" className="text-link">Link it</Link></span></span>) },
            { key: "monthly", header: "A month", align: "right", sort: (r) => r.monthly, render: (r) => money(r.monthly) },
            { key: "since", header: "Paying since", sort: (r) => r.since, render: (r) => formatDate(r.since) },
            { key: "next", header: "Next payment", sort: (r) => r.next, render: (r) => formatDate(r.next) },
            { key: "total", header: "Total paid", align: "right", sort: (r) => r.total, render: (r) => money(r.total) },
            { key: "state", header: "Status", sort: (r) => r.state ?? "", render: (r) => <StateBadge state={r.state} /> },
            { key: "how", header: "How they pay", sort: (r) => r.methods.join(), render: (r) => r.methods.join(", ") || "—" },
            { key: "costs", header: "Costs", align: "right", sort: (r) => r.costs, render: (r) => money(r.costs) },
            { key: "profit", header: "Profit", align: "right", sort: (r) => r.profit, render: (r) => <span className={r.profit < 0 ? "text-[var(--red)]" : "font-semibold"}>{money(r.profit)}</span> },
          ]}
        />
      ) : (
        <EmptyState title="No paying clients yet" description="A business shows here once it has a subscription or a payment." />
      )}
    </Block>
  );
}

function Subscribers({ f, line }: { f: Finance; line: Line }) {
  const subs = f.recurring.filter((r) => r.lineId === line.id);
  const paid = (r: Recurring) => round2(f.entries.filter((e) => e.kind === "in" && e.subscriptionId && e.subscriptionId === r.subscriptionId).reduce((n, e) => n + e.amount, 0));
  const first = (r: Recurring) => f.entries.filter((e) => e.kind === "in" && e.amount > 0 && e.subscriptionId && e.subscriptionId === r.subscriptionId).map((e) => e.day).sort()[0] ?? null;
  const all = subs.map((r) => ({ ...r, total: paid(r), since: first(r) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const plans = [...new Set(all.map((r) => r.plan))].map((plan) => ({ plan, rows: all.filter((r) => r.plan === plan) })).sort((a, b) => b.rows.length - a.rows.length);
  const csv: Cell[][] = [["Plan", "Subscriber", "A month", "Started", "First payment", "Next payment", "Total paid", "Status"], ...plans.flatMap((p) => p.rows.map((r): Cell[] => [p.plan, r.name, r.state === "cancelled" ? null : r.monthly, r.startedOn, r.since, r.next, r.total, STATE_LABELS[r.state]]))];
  if (!plans.length) return <EmptyState title="No subscribers yet" description={`Nobody has a subscription on ${line.name}.`} />;
  return (
    <Block title="Subscribers by plan" csv={{ name: `finance-${line.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-subscribers`, rows: csv }}>
      {plans.map((p) => {
        const split = splitRecurring(p.rows);
        const ended = p.rows.filter((r) => r.state === "cancelled").length;
        return (
          <div key={p.plan} className="flex flex-col gap-3">
            <div>
              <h3 className="text-[16px] font-semibold text-[var(--text)]">{p.plan}</h3>
              <p className="text-[14px] text-[var(--muted)]">
                {split.paying.count} paying, {money(split.paying.monthly)} a month. {split.trial.count} in trial. {split.past_due.count} past due. {ended} cancelled. {money(round2(p.rows.reduce((n, r) => n + r.total, 0)))} paid to date.
              </p>
            </div>
            <Table
              label={p.plan}
              dense
              rows={p.rows}
              columns={[
                { key: "name", header: "Subscriber", sort: (r) => r.name, render: (r) => r.name },
                { key: "monthly", header: "A month", align: "right", sort: (r) => (r.state === "cancelled" ? null : r.monthly), render: (r) => (r.state === "cancelled" ? "—" : money(r.monthly)) },
                { key: "started", header: "Started", sort: (r) => r.startedOn, render: (r) => formatDate(r.startedOn) },
                { key: "since", header: "First payment", sort: (r) => r.since, render: (r) => formatDate(r.since) },
                { key: "next", header: "Next payment", sort: (r) => r.next, render: (r) => formatDate(r.next) },
                { key: "total", header: "Total paid", align: "right", sort: (r) => r.total, render: (r) => money(r.total) },
                { key: "state", header: "Status", sort: (r) => r.state, render: (r) => <StateBadge state={r.state} /> },
              ]}
            />
          </div>
        );
      })}
    </Block>
  );
}

function Outside({ f, line, edit }: { f: Finance; line: Line; edit: string }) {
  const editing = f.outside.find((c) => c.id === edit) ?? null;
  const mine = f.outside.filter((c) => c.line_id === line.id);
  const fields: Field[] = [
    ...(editing ? [] : [{ name: "org_id", label: "Business", type: "select" as const, required: true, options: orgOptions(f) }]),
    { name: "monthly_amount", label: "Amount a month", type: "number", required: true, value: editing?.monthly_amount, hint: editing ? "Months already marked keep the amount they had." : undefined },
    { name: "start_date", label: "First payment day", type: "date", required: true, value: editing?.start_date, hint: "Due on the same day every month." },
    { name: "payment_method", label: "How they pay", required: true, value: editing?.payment_method, hint: "For example check, Zelle or bank transfer." },
    ...(editing ? [{ name: "end_date", label: "Last day (if they left)", type: "date" as const, value: editing.end_date }] : []),
    { name: "line_id", label: "Business line", type: "select", required: true, options: lineOptions(f), value: editing?.line_id ?? line.id },
    { name: "notes", label: "Notes", type: "notes", value: editing?.notes },
  ];
  const back = `/finance/clients?tab=${line.id}#outside`;
  return (
    <Block id="outside" title="Clients who pay another way" note="For anyone who doesn't pay through Stripe. Mark each month as the money arrives: only months marked received count as revenue.">
      {mine.map((c) => {
        const months = dueMonths(c, f.months, f.today);
        return (
          <Card key={c.id} className="flex flex-col gap-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <Link href={`/organizations/${c.org_id}`} className="text-link text-[16px] font-semibold">{f.names.orgs.get(c.org_id)}</Link>
                <p className="text-[14px] text-[var(--muted)]">
                  {money(c.monthly_amount)} a month by {c.payment_method}, since {formatDate(c.start_date)}{c.end_date ? `, until ${formatDate(c.end_date)}` : ""}
                </p>
                {c.notes ? <p className="mt-1 whitespace-pre-wrap text-[14px] text-[var(--muted)]">{c.notes}</p> : null}
              </div>
              <div className="flex items-center gap-4">
                <Link href={`/finance/clients?tab=${line.id}&edit=${c.id}#outside`} className="text-link text-[14px]">Edit</Link>
                <RemoveButton kind="outside-clients" id={c.id} what={`the monthly payments of ${f.names.orgs.get(c.org_id)}`} />
              </div>
            </div>
            {months.length ? (
              <ul className="flex flex-col divide-y divide-[var(--hairline)]">
                {months.map((m) => (
                  <li key={m.month} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <span className="flex flex-wrap items-center gap-2.5 text-[14px] text-[var(--text)]">
                      {monthLabel(m.month)}, {money(m.mark?.amount ?? c.monthly_amount)}
                      {m.mark?.status === "received" ? <Badge tone="green">Received {formatDate(m.mark.received_on)}</Badge> : m.mark ? <Badge tone="red">Missed</Badge> : <Badge tone="yellow">Not marked, due {formatDate(m.due)}</Badge>}
                    </span>
                    <MonthMark key={m.mark?.status ?? "open"} clientId={c.id} month={m.month} due={m.due} today={f.today} status={m.mark?.status ?? null} label={monthLabel(m.month)} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14px] text-[var(--muted)]">The first payment is due {formatDate(c.start_date)}.</p>
            )}
          </Card>
        );
      })}
      <FinanceForm key={editing?.id ?? "new"} kind="outside-clients" id={editing?.id} title={editing ? `Edit ${f.names.orgs.get(editing.org_id)}` : "Add a client who pays another way"} submit={editing ? "Save changes" : "Add client"} fields={fields} backTo={editing ? back : undefined} />
    </Block>
  );
}

function OneOff({ f, line }: { f: Finance; line: Line }) {
  const rows = f.revenue.filter((r) => r.line_id === line.id).sort((a, b) => b.received_on.localeCompare(a.received_on));
  const csv: Cell[][] = [["Date", "What for", "Business", "Amount", "How it was paid", "Notes"], ...rows.map((r): Cell[] => [r.received_on, r.description, r.org_id ? (f.names.orgs.get(r.org_id) ?? null) : null, r.amount, r.payment_method, r.notes])];
  return (
    <Block id="one-off" title="One-off revenue" note="Money received once, outside Stripe. Don't add a build payment here: mark it paid on its proposal and it counts by itself." csv={rows.length ? { name: "finance-one-off-revenue", rows: csv } : undefined}>
      {rows.length ? (
        <Table
          label="One-off revenue"
          rows={rows}
          columns={[
            { key: "on", header: "Date", sort: (r) => r.received_on, render: (r) => formatDate(r.received_on) },
            { key: "what", header: "What for", sort: (r) => r.description, render: (r) => r.description },
            { key: "org", header: "Business", sort: (r) => f.names.orgs.get(r.org_id ?? "") ?? null, render: (r) => (r.org_id ? <Link href={`/organizations/${r.org_id}`} className="text-link">{f.names.orgs.get(r.org_id)}</Link> : "—") },
            { key: "amount", header: "Amount", align: "right", sort: (r) => r.amount, render: (r) => money(r.amount) },
            { key: "how", header: "How it was paid", render: (r) => r.payment_method ?? "—" },
            { key: "delete", header: "", render: (r) => <RemoveButton kind="revenue" id={r.id} what={`"${r.description}"`} /> },
          ]}
        />
      ) : null}
      <FinanceForm
        kind="revenue"
        title="Add one-off revenue"
        submit="Add revenue"
        fields={[
          { name: "description", label: "What for", required: true },
          { name: "amount", label: "Amount", type: "number", required: true },
          { name: "received_on", label: "Day it arrived", type: "date", required: true, max: f.today },
          { name: "org_id", label: "Business (optional)", type: "select", options: orgOptions(f, "No business") },
          { name: "payment_method", label: "How it was paid (optional)" },
          { name: "line_id", label: "Business line", type: "select", required: true, options: lineOptions(f), value: line.id },
          { name: "notes", label: "Notes", type: "notes" },
        ]}
      />
    </Block>
  );
}

export default async function FinanceClientsPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[]; edit?: string | string[] }> }) {
  const f = await openFinance();
  if (!f) return <PageShell title="Clients"><NotLoaded /></PageShell>;
  const params = await searchParams;
  const line = f.lines.find((l) => l.id === one(params.tab)) ?? f.clientsLine;
  return (
    <PageShell title="Clients" subtitle="Who pays, how much, and what is left after their costs.">
      <Tabs label="Business line" tabs={f.lines.map((l) => ({ href: `/finance/clients?tab=${l.id}`, label: l.name, active: l.id === line.id }))} />
      <ThreeWaySplit split={splitRecurring(f.recurring, line.id)} />
      {line.role === "product_plans" ? (
        <Subscribers f={f} line={line} />
      ) : (
        <>
          <Clients f={f} line={line} />
          <Outside f={f} line={line} edit={one(params.edit)} />
        </>
      )}
      <OneOff f={f} line={line} />
    </PageShell>
  );
}
