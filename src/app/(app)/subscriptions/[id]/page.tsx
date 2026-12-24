import { notFound } from "next/navigation";
import Link from "next/link";
import { Card } from "@/shared/ui/Card";
import { Badge } from "@/shared/ui/Badge";
import { Stat } from "@/shared/ui/Stat";
import { LinkButton } from "@/shared/ui/LinkButton";
import { DangerZone } from "@/shared/ui/DangerZone";
import { formatCurrency, formatDate } from "@/shared/format";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSubscriptionDetail, getSubscriptionDeletePreview } from "@/modules/subscriptions/data";
import { STATUS_LABELS, STATUS_TONE } from "@/modules/subscriptions/labels";
import { SubscriptionStatusControl } from "@/modules/subscriptions/SubscriptionControls";
import { LineItemsTable } from "@/modules/subscriptions/LineItemsTable";
import { AddLineItemPanel } from "@/modules/subscriptions/AddLineItemPanel";
import { SUPPORT_TIER_INFO } from "@/modules/assessments/buildTiers";

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="section-label">{label}</p>
      <p className="text-[14px] text-[var(--text)]">{value ?? "—"}</p>
    </div>
  );
}

export default async function SubscriptionDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const detail = await getSubscriptionDetail(supabase, id);
  if (!detail) notFound();

  const { subscription } = detail;
  const { staff } = await getViewer();
  const deletePreview = staff ? await getSubscriptionDeletePreview(supabase, id) : null;

  return (
    <div className="page-container flex flex-1 flex-col gap-6 py-7 sm:py-9">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/subscriptions" className="back-link">
            ← Subscriptions
          </Link>
          <h1 className="page-title">{subscription.plan_name}</h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <Link href={`/organizations/${subscription.org_id}`} className="text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
              {detail.orgName}
            </Link>
            {subscription.support_tier ? <Badge tone="accent">{SUPPORT_TIER_INFO[subscription.support_tier].label}</Badge> : null}
            <Badge tone={STATUS_TONE[subscription.status]}>{STATUS_LABELS[subscription.status]}</Badge>
            {detail.buildPackageLabel ? <span className="text-[14px] text-[var(--muted)]">· from {detail.buildPackageLabel}</span> : null}
          </div>
        </div>
        {staff ? <LinkButton href={`/subscriptions/${id}/edit`}>Edit</LinkButton> : null}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="MRR" value={formatCurrency(detail.mrr)} tone="accent" />
        <Stat label="Software MRR" value={formatCurrency(detail.mrrByCategory.software)} />
        <Stat label="Service MRR" value={formatCurrency(detail.mrrByCategory.service)} />
        <Stat label="Seats" value={subscription.seats ?? "—"} />
      </div>

      <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <p className="section-label">Status</p>
          <div className="mt-1.5">
            {staff ? <SubscriptionStatusControl subscriptionId={id} status={subscription.status} /> : <Badge tone={STATUS_TONE[subscription.status]}>{STATUS_LABELS[subscription.status]}</Badge>}
          </div>
        </div>
        <Field label="Start date" value={formatDate(subscription.start_date)} />
        <Field label="Renewal date" value={subscription.renewal_date ? formatDate(subscription.renewal_date) : "—"} />
        <Field label="First billing date" value={subscription.first_billing_date ? formatDate(subscription.first_billing_date) : "—"} />
        <Field label="Cancelled" value={subscription.cancelled_at ? formatDate(subscription.cancelled_at) : "—"} />
      </Card>

      {staff && subscription.billing_notes ? (
        <Card>
          <p className="mb-2 section-label">Notes</p>
          <p className="whitespace-pre-wrap text-[14px] text-[var(--text)]">{subscription.billing_notes}</p>
        </Card>
      ) : null}

      <div className="flex flex-col gap-4">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Line Items</h2>
        <LineItemsTable lineItems={detail.lineItems} subscriptionId={id} canEdit={staff} />
      </div>

      {staff ? (
        <div className="flex flex-col gap-4">
          <h2 className="text-[17px] font-semibold text-[var(--text)]">Add a Line Item</h2>
          <AddLineItemPanel subscriptionId={id} supportTier={subscription.support_tier} />
        </div>
      ) : null}

      {deletePreview ? (<DangerZone
        itemLabel="this subscription"
        confirmMessage={`Delete "${deletePreview.planName}" for ${detail.orgName}? This also deletes its ${deletePreview.lineItemCount} line item${deletePreview.lineItemCount === 1 ? "" : "s"}. This can't be undone.`}
        deleteUrl={`/api/subscriptions/${id}`}
        redirectUrl="/subscriptions"
      />) : null}
    </div>
  );
}
