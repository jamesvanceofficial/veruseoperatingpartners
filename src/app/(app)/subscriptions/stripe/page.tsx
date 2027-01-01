import Link from "next/link";
import { listParams, pageNumber } from "@/shared/paging";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { LinkButton } from "@/shared/ui/LinkButton";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { listOrgOptions } from "@/modules/organizations/data";
import { listStripeSubscriptions, getRecentSyncRuns, listSyncRuns, isCountedForMrr, isUnmatchedClientSubscription, rowSplit, type StripeSubscriptionRow } from "@/modules/stripe/data";
import { StripeSyncButton } from "@/modules/stripe/StripeSyncButton";
import { AttachOrgControl } from "@/modules/stripe/AttachOrgControl";
import { isStripeConfigured } from "@/modules/stripe/client";
import { formatCurrency, formatDate, formatDateTime } from "@/shared/format";

const MATCH_LABEL = { email: "Matched by email", name: "Matched by company name", manual: "Attached by hand" } as const;

function statusTone(status: string): "green" | "yellow" | "red" | "neutral" {
  if (status === "active") return "green";
  if (status === "trialing") return "yellow";
  if (status === "past_due" || status === "unpaid") return "red";
  return "neutral";
}

export default async function StripeSubscriptionsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createServerSupabase();
  let rows: StripeSubscriptionRow[] = [];
  let runs: Awaited<ReturnType<typeof listSyncRuns>> = { rows: [], total: 0, page: 1 };
  let latest: Awaited<ReturnType<typeof getRecentSyncRuns>> = [];
  let orgs: { id: string; name: string }[] = [];
  let loadError = false;
  try {
    [rows, runs, latest, orgs] = await Promise.all([listStripeSubscriptions(supabase), listSyncRuns(supabase, pageNumber(params.page)), getRecentSyncRuns(supabase), listOrgOptions(supabase)]);
  } catch {
    loadError = true;
  }

  const unmatched = rows.filter(isUnmatchedClientSubscription);
  const linked = rows.filter((r) => !r.is_product_plan && r.org_id !== null);
  const productPlan = rows.filter((r) => r.is_product_plan);
  const other = rows.filter((r) => !r.is_product_plan && r.org_id === null && !isCountedForMrr(r));

  const base: TableColumn<StripeSubscriptionRow>[] = [
    {
      key: "customer",
      header: "Customer",
      sort: (r) => r.customer_name ?? r.customer_email,
      render: (r) => (
        <div id={`sub-${r.id}`}>
          <div className="text-[var(--text)]">{r.customer_name ?? "—"}</div>
          <div className="text-[12.5px] text-[var(--muted)]">{r.customer_email ?? r.stripe_customer_id}</div>
        </div>
      ),
    },
    {
      key: "product",
      header: "Product",
      sort: (r) => r.product_name,
      render: (r) => (
        <div>
          <div>{r.product_name}</div>
          <div className="text-[12.5px] text-[var(--muted)]">
            {r.unit_amount !== null ? `${formatCurrency(r.unit_amount)} × ${r.quantity ?? 1} / ${r.billing_interval}` : null}
            {r.items.length > 1 ? ` · ${r.items.length} items` : null}
          </div>
          {r.items.some((i) => i.is_service) ? (
            <div className="text-[12.5px] text-[var(--accent-text)]">
              Service: {r.items.filter((i) => i.is_service).map((i) => i.product_name).join(", ")} · {formatCurrency(rowSplit(r).now.service)}/mo in Services MRR
            </div>
          ) : null}
        </div>
      ),
    },
    { key: "status", header: "Status", sort: (r) => r.status, render: (r) => <Badge tone={statusTone(r.status)}>{r.status.charAt(0).toUpperCase() + r.status.slice(1).replace(/_/g, " ")}</Badge> },
    { key: "mrr", header: "MRR", align: "right", sort: (r) => r.mrr, render: (r) => formatCurrency(r.mrr) },
    {
      key: "next",
      header: "Next Invoice",
      sort: (r) => r.next_invoice_date,
      align: "right",
      render: (r) => (r.next_invoice_date ? `${formatCurrency(r.next_invoice_amount)} on ${formatDate(r.next_invoice_date)}` : "—"),
    },
    {
      key: "scheduled",
      header: "Scheduled Change",
      sort: (r) => r.scheduled_change_at,
      align: "right",
      render: (r) => (r.scheduled_change_at ? `${formatCurrency(r.scheduled_mrr)}/mo from ${formatDate(r.scheduled_change_at)}` : "—"),
    },
  ];

  return (
    <PageShell title="Stripe Subscriptions" subtitle="Synced read-only from the connected Stripe account, hourly and on demand. Nothing here writes to Stripe.">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-[14px] text-[var(--muted)]">
          {isStripeConfigured() ? "Stripe connected." : <span className="text-[var(--red)]">Stripe isn&apos;t connected — STRIPE_SECRET_KEY is not set.</span>} Last sync:{" "}
          {latest[0] ? `${formatDateTime(latest[0].started_at)} (${{ success: "worked", error: "failed", running: "running now" }[latest[0].status]}${latest[0].error ? `: ${latest[0].error}` : ""})` : "never"}.
        </p>
        <div className="flex items-start gap-2">
          <LinkButton href="/subscriptions" variant="secondary">
            Billing
          </LinkButton>
          <StripeSyncButton />
        </div>
      </div>

      <p className="text-[14px] text-[var(--muted)]">
        To count a Stripe product as a resold service (VA placement, marketing management, SEO, social, bookkeeping), give the product — or one of its prices — the
        metadata <code>verus_category</code> = <code>service</code> in Stripe. Picked up on the next sync. Optional <code>verus_service</code> (va, marketing, seo,
        social, bookkeeping) names which service, for duplicate checks against COMPASS line items.
      </p>

      {loadError ? (
        <EmptyState title="Stripe sync isn't set up yet" description="The database migrations may not have been run yet." />
      ) : (
        <>
          <section className="flex flex-col gap-3">
            <p className="section-label">Unmatched Client Subscriptions ({unmatched.length})</p>
            {unmatched.length === 0 ? (
              <p className="text-[14px] text-[var(--muted)]">Every active client subscription is linked to an organization.</p>
            ) : (
              <>
                <p className="text-[14px] text-[var(--muted)]">
                  No organization matched by customer email or company name. Attach each to an existing organization by hand — COMPASS never creates one automatically. Not counted in
                  Client or Total MRR until attached.
                </p>
                <Table
                  columns={[
                    ...base,
                    { key: "attach", header: "Attach To", align: "right", render: (r) => <AttachOrgControl stripeSubscriptionRowId={r.id} orgs={orgs} /> },
                  ]}
                  rows={unmatched}
                />
              </>
            )}
          </section>

          <section id="clients" className="flex flex-col gap-3">
            <p className="section-label">Client Subscriptions · Client MRR ({linked.length})</p>
            {linked.length === 0 ? (
              <p className="text-[14px] text-[var(--muted)]">None linked yet.</p>
            ) : (
              <Table
                columns={[
                  {
                    key: "org",
                    header: "Organization",
                    sort: (r) => r.organization?.name,
                    render: (r) => (
                      <div>
                        <Link href={`/organizations/${r.org_id}`} className="text-[var(--accent-text)] hover:underline">
                          {r.organization?.name ?? "—"}
                        </Link>
                        <div className="text-[12.5px] text-[var(--muted)]">{r.match_method ? MATCH_LABEL[r.match_method] : null}</div>
                      </div>
                    ),
                  },
                  ...base,
                  {
                    key: "reassign",
                    header: "Change Organization",
                    align: "right",
                    render: (r) => <AttachOrgControl stripeSubscriptionRowId={r.id} orgs={orgs} currentOrgId={r.org_id} label="Move" />,
                  },
                ]}
                rows={linked}
              />
            )}
          </section>

          <section id="products" className="flex flex-col gap-3">
            <p className="section-label">Verus Trading Bot Subscribers · Product MRR ({productPlan.length})</p>
            <p className="text-[14px] text-[var(--muted)]">Product-plan subscribers are individuals, not client organizations — never matched and never flagged.</p>
            {productPlan.length === 0 ? <p className="text-[14px] text-[var(--muted)]">None synced yet.</p> : <Table columns={base} rows={productPlan} />}
          </section>

          {other.length > 0 ? (
            <section className="flex flex-col gap-3">
              <p className="section-label">Ended or Not Active ({other.length})</p>
              <Table columns={base} rows={other} />
            </section>
          ) : null}

          <section id="syncs" className="flex flex-col gap-3">
            <p className="section-label">Every time Stripe was read</p>
            {runs.total === 0 ? (
              <p className="text-[14px] text-[var(--muted)]">No sync has run yet.</p>
            ) : (
              <>
              <Table
                partial
                columns={[
                  { key: "started", header: "Started", sort: (r) => r.started_at, render: (r) => formatDateTime(r.started_at) },
                  { key: "trigger", header: "Trigger", render: (r) => (r.trigger === "manual" ? "Button" : "Hourly") },
                  { key: "status", header: "Result", render: (r) => <Badge tone={r.status === "success" ? "green" : r.status === "error" ? "red" : "yellow"}>{r.status === "success" ? "Worked" : r.status === "error" ? "Failed" : "Running"}</Badge> },
                  { key: "synced", header: "Subscriptions", align: "right", render: (r) => r.subscriptions_synced ?? "—" },
                  { key: "matched", header: "Newly Matched", align: "right", render: (r) => r.newly_matched ?? "—" },
                  { key: "error", header: "Error", render: (r) => r.error ?? "" },
                ]}
                rows={runs.rows}
              />
              <Pager paged={runs} path="/subscriptions/stripe" hash="#syncs" />
              </>
            )}
          </section>
        </>
      )}
    </PageShell>
  );
}
