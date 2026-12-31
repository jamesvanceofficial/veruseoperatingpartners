import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getDealProposalState, getProposalDetail, getProposalDeletePreview, getProposalPackage } from "@/modules/proposals/data";
import { STATUS_LABELS, STATUS_TONE } from "@/modules/proposals/labels";
import { ProposalDocument } from "@/modules/proposals/ProposalDocument";
import { PaymentSchedule } from "@/modules/proposals/PaymentSchedule";
import { payButtonLabel } from "@/modules/proposals/paymentPlan";
import { AcceptedNotice, DeclinedNotice, ProposalAcceptDeclineWidget } from "@/modules/proposals/ProposalAcceptDeclineWidget";
import { listPayments } from "@/modules/proposals/schedule";
import { ProposalShareLinkPanel } from "@/modules/proposals/ProposalShareLinkPanel";
import { getLastSend, suggestedRecipient } from "@/modules/proposals/send";
import { SendToClient } from "@/modules/proposals/SendToClient";
import { MarkSentButton } from "@/modules/proposals/MarkSentButton";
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

  const [existingBuildPackage, payments, state] = await Promise.all([getProposalPackage(supabase, proposal), listPayments(supabase, { proposalId: id }), proposal.opportunity_id ? getDealProposalState(supabase, proposal.opportunity_id) : null]);
  const lost = state?.lost ?? false;
  const payLabel = payButtonLabel(proposal.payment_terms);

  const isActive = shareLinkActive(proposal);
  const canSend = canEdit && !lost && (proposal.status === "draft" || proposal.status === "sent");
  const [recipient, lastSend] = canSend ? await Promise.all([suggestedRecipient(supabase, proposal), getLastSend(supabase, proposal)]) : [null, null];

  let deleteConfirmMessage = "";
  if (canEdit) {
    const preview = await getProposalDeletePreview(supabase, id);
    deleteConfirmMessage = `Delete this proposal for ${preview.companyName} (status: ${STATUS_LABELS[preview.status]})? This cannot be undone.${preview.payments ? ` Its payment schedule goes too: ${preview.payments} payment${preview.payments === 1 ? "" : "s"}, ${preview.paid} marked paid.` : ""}`;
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
            {proposal.status === "draft" && !lost ? <MarkSentButton proposalId={id} /> : null}
            <LinkButton href={`/proposals/${id}/edit`}>Edit proposal</LinkButton>
          </div>
        ) : null}
      </div>

      {lost && (proposal.status === "draft" || proposal.status === "sent") ? (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[14px] text-[var(--text)]">This business is Lost or disqualified, so the proposal can&apos;t be sent. Bring it back on its page first.</p>
          <LinkButton href={`/organizations/${proposal.org_id}`}>Open the business</LinkButton>
        </Card>
      ) : null}

      {recipient ? (
        <Card>
          {/* The key brings in what was saved after a send. */}
          <SendToClient key={proposal.sent_at ?? "new"} proposalId={id} recipient={recipient} onProposal={proposal.client_email} lastSentAt={proposal.sent_at} lastSend={lastSend} />
        </Card>
      ) : null}

      {canEdit && (!lost || isActive) ? (
        <ProposalShareLinkPanel key={proposal.share_token ?? "none"} proposalId={id} initialToken={proposal.share_token} initialExpiresAt={proposal.share_token_expires_at} initialActive={isActive} />
      ) : null}

      {canSend ? (
        <Card className="flex flex-col gap-2 text-[14px] leading-relaxed text-[var(--muted)]">
          {proposal.status === "draft" ? <p>Sending it yourself instead? Give the client the private link above and press &quot;Mark as sent&quot;. That sends no email.</p> : null}
          <p>
            {proposal.client_email ? <>Reminders and the signed confirmation go to <span className="text-[var(--text)]">{proposal.client_email}</span>.</> : <span className="text-[var(--yellow)]">No client email is set, so reminders and the confirmation can&apos;t be sent. &quot;Send to client&quot; sets it, or add one with Edit proposal.</span>}
          </p>
          <p>{proposal.payment_link ? "A payment link is set. They see the \"" + payLabel + "\" button after they accept." : "No payment link is set. You can paste one in with Edit proposal; without it they are told you'll be in touch about payment."}</p>
          {proposal.call_notes_text ? <p className="text-[var(--yellow)]">Your call notes are in this document under &quot;From our call&quot;, and the client will read them. Edit or clear them first.</p> : null}
        </Card>
      ) : null}

      {proposal.status === "accepted" ? (
        <Card className="flex flex-wrap items-center justify-between gap-3">
          {existingBuildPackage ? (
            <>
              <p className="text-[14px] text-[var(--muted)]">
                Accepted{proposal.signed_name ? ` by ${proposal.signed_name}` : ""}. The build package was made from this proposal.{proposal.payment_link ? "" : " No payment link was set, so they have not been asked to pay."}
              </p>
              <LinkButton href={`/build-packages/${existingBuildPackage.id}`}>View build package →</LinkButton>
            </>
          ) : proposal.answered_done_at && proposal.assessment_id && proposal.source === "full_assessment" ? (
            <>
              <p className="text-[14px] text-[var(--muted)]">Accepted, and its build package is no longer there. You can make a new one from the assessment.</p>
              {canEdit ? <CreateBuildPackageButton assessmentId={proposal.assessment_id} /> : null}
            </>
          ) : (
            <p className="text-[14px] text-[var(--muted)]">{proposal.answered_done_at ? "Accepted. It has no build package." : "Accepted. The build package is being made; reload in a few minutes."}</p>
          )}
        </Card>
      ) : null}

      {payments.length ? (
        <Card className="flex flex-col gap-2">
          <h2 className="text-[17px] font-semibold text-[var(--text)]">Payment schedule</h2>
          <p className="text-[14px] text-[var(--muted)]">The hourly Stripe sync marks a payment paid when it sees one from this client for the same amount. You can also mark it here.</p>
          <PaymentSchedule payments={payments} staff={canEdit} />
        </Card>
      ) : null}

      {proposal.status === "declined" && proposal.decline_reason ? (
        <Card>
          <p className="section-label mb-1">Decline reason</p>
          <p className="text-[14px] text-[var(--text)]">{proposal.decline_reason}</p>
        </Card>
      ) : null}

      {/* The same document the client opens, print rules included. */}
      <div className="client-report print-doc overflow-hidden rounded-[20px] border border-[var(--hairline-strong)]">
        <ProposalDocument
          proposal={proposal}
          preparedByName={preparedByName}
          payments={payments}
          response={
            proposal.status === "accepted" ? (
              <AcceptedNotice paymentUrl={proposal.payment_link} payLabel={payLabel} paid={Boolean(payments.find((p) => p.number === 0)?.paid_on)} />
            ) : proposal.status === "declined" ? (
              <DeclinedNotice />
            ) : (
              <ProposalAcceptDeclineWidget token="" payLabel={payLabel} preview />
            )
          }
        />
      </div>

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
