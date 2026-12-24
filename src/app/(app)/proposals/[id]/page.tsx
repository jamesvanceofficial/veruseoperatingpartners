import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getProposalDetail, getProposalDeletePreview } from "@/modules/proposals/data";
import { STATUS_LABELS, STATUS_TONE } from "@/modules/proposals/labels";
import { ProposalDocument } from "@/modules/proposals/ProposalDocument";
import { ProposalShareLinkPanel } from "@/modules/proposals/ProposalShareLinkPanel";
import { MarkSentButton } from "@/modules/proposals/MarkSentButton";
import { getBuildPackageByAssessmentId } from "@/modules/buildPackages/data";
import { CreateBuildPackageButton } from "@/modules/buildPackages/CreateBuildPackageButton";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { DangerZone } from "@/shared/ui/DangerZone";

export default async function ProposalDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const detail = await getProposalDetail(supabase, id);
  if (!detail) notFound();

  const { proposal, orgName, preparedByName } = detail;

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  const existingBuildPackage = proposal.assessment_id ? await getBuildPackageByAssessmentId(supabase, proposal.assessment_id) : null;

  const isActive = shareLinkActive(proposal);

  let deleteConfirmMessage = "";
  if (canEdit) {
    const preview = await getProposalDeletePreview(supabase, id);
    deleteConfirmMessage = `Delete this proposal for ${preview.companyName} (status: ${STATUS_LABELS[preview.status]})? This cannot be undone.`;
  }

  return (
    <div className="page-container flex flex-1 flex-col gap-6 py-7 sm:py-9">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/proposals" className="back-link">
            ← Proposals
          </Link>
          <h1 className="page-title">{proposal.company_name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[proposal.status]}>{STATUS_LABELS[proposal.status]}</Badge>
            <Link href={`/organizations/${proposal.org_id}`} className="text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
              {orgName}
            </Link>
          </div>
        </div>
        {canEdit ? (
          <div className="flex flex-wrap items-center gap-2">
            {proposal.status === "draft" ? <MarkSentButton proposalId={id} /> : null}
            <LinkButton href={`/proposals/${id}/edit`}>Edit proposal</LinkButton>
          </div>
        ) : null}
      </div>

      {canEdit ? (
        <ProposalShareLinkPanel proposalId={id} initialToken={proposal.share_token} initialExpiresAt={proposal.share_token_expires_at} initialActive={isActive} />
      ) : null}

      {proposal.status === "accepted" ? (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          {existingBuildPackage ? (
            <>
              <p className="text-[14px] text-[var(--muted)]">This proposal&apos;s build package has already been created.</p>
              <LinkButton href={`/build-packages/${existingBuildPackage.id}`}>View build package →</LinkButton>
            </>
          ) : proposal.assessment_id ? (
            <>
              <p className="text-[14px] text-[var(--muted)]">Accepted — create the build package from the source assessment.</p>
              {canEdit ? <CreateBuildPackageButton assessmentId={proposal.assessment_id} /> : null}
            </>
          ) : (
            <p className="text-[14px] text-[var(--muted)]">Accepted — no source assessment on file, so no build package can be generated automatically.</p>
          )}
        </Card>
      ) : null}

      {proposal.status === "declined" && proposal.decline_reason ? (
        <Card>
          <p className="section-label mb-1">Decline reason</p>
          <p className="text-[14px] text-[var(--text)]">{proposal.decline_reason}</p>
        </Card>
      ) : null}

      <Card className="mx-auto w-full max-w-[1000px] p-5! sm:p-8!">
        <ProposalDocument proposal={proposal} preparedByName={preparedByName} />
      </Card>

      {canEdit ? (
        <DangerZone itemLabel="this proposal" confirmMessage={deleteConfirmMessage} deleteUrl={`/api/proposals/${id}`} redirectUrl="/proposals" />
      ) : null}
    </div>
  );
}

/** A share link works while it exists, isn't revoked and hasn't expired. Kept out of render: it reads the clock. */
function shareLinkActive(r: { share_token: string | null; share_token_revoked_at: string | null; share_token_expires_at: string | null }): boolean {
  return Boolean(r.share_token) && !r.share_token_revoked_at && (!r.share_token_expires_at || new Date(r.share_token_expires_at).getTime() > Date.now());
}
