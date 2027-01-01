import Link from "next/link";
import { SUPPORT_TIER_INFO, SUPPORT_TIERS } from "@/modules/assessments/buildTiers";
import { BILLING_STATE_LABELS, BILLING_STATES, listBilling, PAYMENT_TYPE_LABELS, PAYMENT_TYPES, type BillingRow } from "@/modules/billing/data";
import { PaymentTypeSelect } from "@/modules/billing/PaymentTypeSelect";
import { businessUrl } from "@/modules/organizations/tabs";
import { listSubscriptions } from "@/modules/subscriptions/data";
import { STATUS_LABELS } from "@/modules/subscriptions/labels";
import { SubscriptionListTable } from "@/modules/subscriptions/SubscriptionListTable";
import { SUBSCRIPTION_STATUSES } from "@/modules/subscriptions/types";
import { formatDate, formatMoney } from "@/shared/format";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { LinkButton } from "@/shared/ui/LinkButton";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { Table, type TableColumn } from "@/shared/ui/Table";

export const metadata = { title: "Billing" };

const VIEWS = [
  { key: "clients", label: "Every client" },
  { key: "plans", label: "Support plans" },
] as const;
const TONE = { paid: "green", due: "yellow", overdue: "red" } as const;

const COLUMNS: TableColumn<BillingRow & { id: string }>[] = [
  { key: "name", header: "Client", render: (r) => <Link href={businessUrl(r.org_id, "payments")} className="text-link inline-flex min-h-11 items-center font-semibold">{r.name}</Link> },
  {
    key: "kind",
    header: "How they pay",
    render: (r) => (
      <PaymentTypeSelect
        orgId={r.org_id}
        name={r.name}
        value={r.chosen_type ?? ""}
        options={[{ value: "", label: r.kind && !r.chosen_type ? PAYMENT_TYPE_LABELS[r.kind] : "Work it out from their payments" }, ...PAYMENT_TYPES.filter((t) => r.chosen_type || t !== r.kind).map((t) => ({ value: t, label: PAYMENT_TYPE_LABELS[t] }))]}
      />
    ),
  },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    render: (r) =>
      r.hidden ? (
        <span className="text-[var(--muted)]">Only the owner sees this</span>
      ) : (
        <span className="tabular-nums">
          {r.amount === null ? "—" : `${formatMoney(r.amount)}${r.kind === "monthly" ? " a month" : ""}`}
          {r.kind !== "monthly" && r.monthly ? <span className="block text-[13px] text-[var(--muted)]">and {formatMoney(r.monthly)} a month</span> : null}
        </span>
      ),
  },
  { key: "next", header: "Next payment due", render: (r) => (r.next_due ? formatDate(r.next_due) : "—") },
  { key: "state", header: "State", render: (r) => (r.state ? <Badge tone={TONE[r.state]}>{BILLING_STATE_LABELS[r.state]}</Badge> : <Badge>Nothing set up</Badge>) },
];

/** Stage 70 — every client and how they pay: monthly, one time, or a deposit and then payments. */
export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const view = params.view === "plans" ? "plans" : "clients";
  return (
    <PageShell
      title="Billing"
      subtitle="Every client, how they pay, and what is due next."
      actions={
        <>
          <LinkButton href="/subscriptions/stripe">Stripe subscriptions</LinkButton>
          <LinkButton href="/subscriptions/new">New support plan</LinkButton>
        </>
      }
    >
      <nav aria-label="Show" className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <Link key={v.key} href={v.key === "clients" ? "/subscriptions" : "/subscriptions?view=plans"} aria-current={view === v.key ? "page" : undefined} className={buttonClassName({ variant: view === v.key ? "primary" : "secondary" })}>
            {v.label}
          </Link>
        ))}
      </nav>
      {view === "clients" ? <Clients params={params} /> : <Plans params={params} />}
    </PageShell>
  );
}

async function Clients({ params }: { params: Record<string, string | undefined> }) {
  const owner = (await getViewer()).profile?.role === "verus_admin";
  const paged = await loadList("billing", () => listBilling(createAdminClient(), { q: params.q, kind: params.kind, state: params.state, page: pageNumber(params.page) }, owner));
  return (
    <ListScreen
      path="/subscriptions"
      params={params}
      filters={[
        { name: "kind", label: "How they pay", all: "Every way of paying", options: [...PAYMENT_TYPES.map((t) => ({ value: t, label: PAYMENT_TYPE_LABELS[t] })), { value: "none", label: "Nothing set up" }] },
        { name: "state", label: "State", all: "Every state", options: BILLING_STATES.map((s) => ({ value: s, label: BILLING_STATE_LABELS[s] })) },
      ]}
      paged={paged}
      empty={{ title: "No clients yet", description: "A business shows here once it becomes a client." }}
    >
      <Table label="Billing" columns={COLUMNS} rows={(paged?.rows ?? []).map((r) => ({ ...r, id: r.org_id }))} partial />
    </ListScreen>
  );
}

async function Plans({ params }: { params: Record<string, string | undefined> }) {
  const supabase = await createClient();
  const status = SUBSCRIPTION_STATUSES.find((s) => s === params.status);
  const tier = SUPPORT_TIERS.find((t) => t === params.tier);
  const paged = await loadList("support plans", () => listSubscriptions(supabase, { status, tier, page: pageNumber(params.page) }));
  return (
    <ListScreen
      path="/subscriptions"
      params={{ ...params, view: "plans" }}
      keep={["view"]}
      search={null}
      filters={[
        { name: "status", label: "Status", all: "Every status", options: SUBSCRIPTION_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })) },
        { name: "tier", label: "Plan", all: "Every plan", options: SUPPORT_TIERS.map((t) => ({ value: t, label: SUPPORT_TIER_INFO[t].label })) },
      ]}
      paged={paged}
      empty={{ title: "No support plans yet", description: "Create one from a finished build, or start one by hand." }}
    >
      <SubscriptionListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
    </ListScreen>
  );
}
