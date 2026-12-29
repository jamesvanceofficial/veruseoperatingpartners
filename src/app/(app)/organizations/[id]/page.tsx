import { notFound } from "next/navigation";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getOrganizationOverview, getOrganizationDeletePreview } from "@/modules/organizations/data";
import { ORG_TYPE_LABELS, ORG_STATUS_LABELS, HEALTH_LABELS } from "@/modules/organizations/labels";
import { getLeadSource, listTimeline } from "@/modules/automation/data";
import { CommunicationTimeline } from "@/modules/automation/CommunicationTimeline";
import { CallPrepCard } from "@/modules/marketingOps/ui/CallPrepCard";
import { LeadSourceCard } from "@/modules/automation/LeadSourceCard";
import { PaymentSchedule } from "@/modules/proposals/PaymentSchedule";
import { listPayments } from "@/modules/proposals/schedule";
import { Card } from "@/shared/ui/Card";
import { Stat } from "@/shared/ui/Stat";
import { DangerZone } from "@/shared/ui/DangerZone";
import { formatCurrency, formatDate, formatNumber } from "@/shared/format";

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="section-label">{label}</p>
      <p className="text-[14px] text-[var(--text)]">{value ?? "—"}</p>
    </div>
  );
}

export default async function OrganizationOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const overview = await getOrganizationOverview(supabase, id);
  if (!overview) notFound();

  const { org } = overview;

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  // Stage 50 — staff only, like the tables behind them.
  const [lead, timeline, payments] = canEdit ? await Promise.all([getLeadSource(supabase, { orgId: id }), listTimeline(supabase, id), listPayments(supabase, { orgId: id })]) : [null, null, []];

  let deleteConfirmMessage = "";
  if (canEdit) {
    const preview = await getOrganizationDeletePreview(supabase, id);
    const lines = [`Delete ${org.name}? This cannot be undone.`];
    if (preview.items.length > 0) {
      lines.push("This will also permanently delete:");
      lines.push(...preview.items.map((i) => `• ${i.count} ${i.label}`));
    }
    if (preview.linkedProfileCount > 0) {
      lines.push(`Note: ${preview.linkedProfileCount} user login(s) tied to this org will lose their org access (not deleted).`);
    }
    deleteConfirmMessage = lines.join("\n");
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Enterprise Score"
          value={overview.latestAssessment?.score ?? "—"}
          hint={overview.latestAssessment ? (overview.latestAssessment.band ?? undefined) : "No completed assessment yet"}
          tone="accent"
        />
        {canEdit ? (
          <Stat
            label="Client Health"
            value={overview.healthStatus ? HEALTH_LABELS[overview.healthStatus] : "—"}
            hint={overview.healthPeriod ? formatDate(overview.healthPeriod) : "Not scored yet"}
            tone={overview.healthStatus ?? "neutral"}
          />
        ) : null}
        <Stat label="Current MRR" value={formatCurrency(overview.mrr)} hint="Sum of active subscription line items" />
        <Stat label="Lifetime Revenue" value={formatCurrency(overview.lifetimeRevenue)} hint="Net paid revenue transactions" />
      </div>

      <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Type" value={ORG_TYPE_LABELS[org.type]} />
        <Field label="Status" value={ORG_STATUS_LABELS[org.status]} />
        <Field label="Industry" value={org.industry} />
        <Field label="Website" value={org.website} />
        <Field label="Phone" value={org.phone} />
        <Field label="Primary address" value={org.primary_address} />
        <Field label="Employees (est.)" value={formatNumber(org.employee_count_estimate)} />
        <Field label="Annual revenue (est.)" value={formatCurrency(org.annual_revenue_estimate)} />
        <Field label="Locations" value={formatNumber(org.location_count)} />
        {canEdit ? <Field label="Source" value={org.source} /> : null}
        {canEdit ? <Field label="Referred by" value={overview.referredByName} /> : null}
        <Field label="Assigned owner" value={overview.ownerName} />
        <Field label="Created" value={formatDate(org.created_at)} />
        <Field label="Last updated" value={formatDate(org.updated_at)} />
      </Card>

      {payments.length ? (
        <Card className="flex flex-col gap-2">
          <p className="section-label">Build payments</p>
          <PaymentSchedule payments={payments} staff />
        </Card>
      ) : null}

      {/* VERUS's own notes about the company. */}
      {canEdit ? (
        <Card>
          <p className="mb-2 section-label">Notes</p>
          <p className="whitespace-pre-wrap text-[14px] text-[var(--text)]">{org.notes ?? "No notes yet."}</p>
        </Card>
      ) : null}

      {lead ? <LeadSourceCard lead={lead} /> : null}
      {lead ? <CallPrepCard supabase={supabase} leadId={lead.id} /> : null}
      {timeline ? <CommunicationTimeline entries={timeline} /> : null}

      {canEdit ? (
        <DangerZone
          itemLabel="this organization"
          confirmMessage={deleteConfirmMessage}
          deleteUrl={`/api/organizations/${org.id}`}
          redirectUrl="/organizations"
        />
      ) : null}
    </div>
  );
}
