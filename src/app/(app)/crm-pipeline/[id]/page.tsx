import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getOpportunityDetail, getOpportunityDeletePreview } from "@/modules/opportunities/data";
import { STAGE_LABELS, STAGE_TONE } from "@/modules/opportunities/labels";
import { DisqualifyButton } from "@/modules/opportunities/DisqualifyButton";
import { RequalifyButton } from "@/modules/opportunities/RequalifyButton";
import { ReviewPanel } from "@/modules/opportunities/ReviewPanel";
import { isDisqualified } from "@/modules/opportunities/moves";
import { DealProposal } from "@/modules/proposals/DealProposal";
import { getLeadSource } from "@/modules/automation/data";
import { CallPrepCard } from "@/modules/marketingOps/ui/CallPrepCard";
import { LeadSourceCard } from "@/modules/automation/LeadSourceCard";
import { Card } from "@/shared/ui/Card";
import { Badge } from "@/shared/ui/Badge";
import { LinkButton } from "@/shared/ui/LinkButton";
import { DangerZone } from "@/shared/ui/DangerZone";
import { formatCurrency, formatDate } from "@/shared/format";

function Field({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <p className="section-label">{label}</p>
      <p className="text-[14px] text-[var(--text)]">{value ?? "—"}</p>
    </div>
  );
}

export default async function OpportunityDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const detail = await getOpportunityDetail(supabase, id);
  if (!detail) notFound();

  const { opportunity, orgName, ownerName, primaryContactName, stageHistory } = detail;

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  const lead = canEdit ? await getLeadSource(supabase, { opportunityId: id }) : null;

  const review = lead?.review_reason && !lead.reviewed_at ? { leadId: lead.id, reason: lead.review_reason } : null;

  let deleteConfirmMessage = "";
  if (canEdit) {
    const preview = await getOpportunityDeletePreview(supabase, id);
    const lines = [`Delete "${opportunity.name}"? This cannot be undone.`];
    if (preview.linkedItems.length > 0) {
      lines.push("Linked records below will be kept but unlinked from this opportunity:");
      lines.push(...preview.linkedItems.map((i) => `• ${i.count} ${i.label}`));
    }
    deleteConfirmMessage = lines.join("\n");
  }

  return (
    <div className="page-container flex flex-1 flex-col gap-6 py-7 sm:py-9">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/crm-pipeline" className="back-link">
            ← CRM Pipeline
          </Link>
          <h1 className="page-title">{opportunity.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={STAGE_TONE[opportunity.stage]}>{STAGE_LABELS[opportunity.stage]}</Badge>
            {review ? <Badge tone="yellow">Needs review</Badge> : null}
            <Link href={`/organizations/${opportunity.org_id}`} className="text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
              {orgName}
            </Link>
          </div>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            <DealProposal supabase={supabase} opportunityId={id} />
            <LinkButton href={`/crm-pipeline/${id}/edit`}>Edit opportunity</LinkButton>
            {isDisqualified(opportunity) ? <RequalifyButton opportunityId={id} /> : opportunity.stage !== "client" && !review ? <DisqualifyButton target={{ opportunityId: id }} /> : null}
          </div>
        ) : null}
      </div>

      {review ? <ReviewPanel {...review} /> : null}

      <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Organization" value={<Link href={`/organizations/${opportunity.org_id}`} className="hover:text-[var(--accent-text)]">{orgName}</Link>} />
        <Field label="Primary contact" value={primaryContactName} />
        <Field label="Owner" value={ownerName} />
        <Field label="Source" value={opportunity.source} />
        <Field label="Expected value" value={formatCurrency(opportunity.expected_value)} />
        <Field label="Probability" value={opportunity.probability !== null ? `${opportunity.probability}%` : null} />
        <Field label="Next action" value={opportunity.next_action} />
        <Field label="Next action date" value={formatDate(opportunity.next_action_date)} />
        <Field label="Lost reason" value={opportunity.lost_reason} />
        <Field label="Stage changed" value={formatDate(opportunity.stage_changed_at)} />
        <Field label="Created" value={formatDate(opportunity.created_at)} />
        <Field label="Last updated" value={formatDate(opportunity.updated_at)} />
      </Card>

      {lead ? <LeadSourceCard lead={lead} /> : null}
      {lead ? <CallPrepCard supabase={supabase} leadId={lead.id} hideProposal /> : null}

      <Card className="flex flex-col gap-3">
        <p className="section-label">Pain Points</p>
        <p className="whitespace-pre-wrap text-[14px] text-[var(--text)]">{opportunity.pain_points ?? "None recorded."}</p>
      </Card>

      <Card className="flex flex-col gap-3">
        <p className="section-label">Business Goals</p>
        <p className="whitespace-pre-wrap text-[14px] text-[var(--text)]">{opportunity.business_goals ?? "None recorded."}</p>
      </Card>

      <Card className="flex flex-col gap-3">
        <p className="section-label">Notes</p>
        <p className="whitespace-pre-wrap text-[14px] text-[var(--text)]">{opportunity.notes ?? "No notes yet."}</p>
      </Card>

      <Card className="flex flex-col gap-2">
        <p className="mb-1 section-label">Stage History</p>
        {stageHistory.length === 0 ? (
          <p className="text-[14px] text-[var(--muted)]">No stage changes recorded yet.</p>
        ) : (
          <div className="flex flex-col divide-y divide-[var(--hairline)]">
            {stageHistory.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  {h.from_stage ? <Badge tone={STAGE_TONE[h.from_stage]}>{STAGE_LABELS[h.from_stage]}</Badge> : <Badge>Created</Badge>}
                  <span className="text-[var(--muted)]">→</span>
                  <Badge tone={STAGE_TONE[h.to_stage]}>{STAGE_LABELS[h.to_stage]}</Badge>
                </div>
                <div className="text-right">
                  <p className="text-[14px] text-[var(--text)]">{formatDate(h.changed_at)}</p>
                  <p className="text-[12.5px] text-[var(--muted)]">{h.changedByName ?? "Automatic"}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {canEdit ? (
        <DangerZone
          itemLabel="this opportunity"
          confirmMessage={deleteConfirmMessage}
          deleteUrl={`/api/opportunities/${id}`}
          redirectUrl="/crm-pipeline"
        />
      ) : null}
    </div>
  );
}
