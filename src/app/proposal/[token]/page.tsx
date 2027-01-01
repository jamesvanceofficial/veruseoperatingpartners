import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { after } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { BUILD_TIER_INFO } from "@/modules/assessments/buildTiers";
import { getProposalByToken, recordView } from "@/modules/proposals/data";
import { payButtonLabel, planLines, planOf } from "@/modules/proposals/paymentPlan";
import { ProposalDocument } from "@/modules/proposals/ProposalDocument";
import { AcceptBar, AcceptedNotice, DeclinedNotice, ProposalAcceptDeclineWidget } from "@/modules/proposals/ProposalAcceptDeclineWidget";
import { listPayments } from "@/modules/proposals/schedule";
import { formatMoney } from "@/shared/format";
import { getSessionUser } from "@/shared/session";
import { OwnerZone } from "@/shared/ui/OwnerZone";
import { loadOwnerZone } from "@/shared/ownerTimeServer";
import { PrintButton } from "@/shared/ui/PrintButton";

export const metadata: Metadata = { title: "Proposal | VERUS", robots: { index: false }, referrer: "no-referrer" };

// Public, unauthenticated — same pattern as /assessment/[token]. The
// token, resolved once by getProposalByToken (which already checks
// revoked/expired), is what authorizes this page, not a session. Every
// read goes through the admin client since proposals RLS is staff-only.
// No internal controls anywhere on this page — no edit, no status
// override, no delete.
export default async function PublicProposalPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();

  const proposal = await getProposalByToken(admin, token);
  if (!proposal) notFound();

  // Ours don't count: staff check the page before and after it is sent.
  const user = proposal.status === "sent" ? await getSessionUser().catch(() => null) : null;
  if (proposal.status === "sent" && !user) after(() => recordView(admin, proposal.id));

  const zone = await loadOwnerZone();
  const [preparedBy, payments] = await Promise.all([
    proposal.prepared_by ? admin.from("profiles").select("full_name, email").eq("id", proposal.prepared_by).maybeSingle() : null,
    proposal.status === "accepted" ? listPayments(admin, { proposalId: proposal.id }) : [],
  ]);
  const preparedByName = (preparedBy?.data?.full_name as string | undefined) ?? (preparedBy?.data?.email as string | undefined) ?? null;
  const payLabel = payButtonLabel(proposal.payment_terms);
  const price = proposal.build_price === null ? null : Number(proposal.build_price);
  const first = planLines(price, planOf(proposal))[0];

  return (
    <OwnerZone zone={zone}>
      <div className="app client-report flex flex-1 flex-col">
        <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[var(--ground)] px-4 py-2 sm:px-6">
          <span className="text-[14px] text-[var(--muted)]">Confidential proposal</span>
          <PrintButton>Download PDF</PrintButton>
        </div>

        <ProposalDocument
          proposal={proposal}
          preparedByName={preparedByName}
          payments={payments}
          response={
            proposal.status === "sent" ? (
              <ProposalAcceptDeclineWidget token={token} payLabel={payLabel} />
            ) : proposal.status === "accepted" ? (
              <AcceptedNotice paymentUrl={proposal.payment_link} payLabel={payLabel} paid={Boolean(payments.find((p) => p.number === 0)?.paid_on)} />
            ) : proposal.status === "declined" ? (
              <DeclinedNotice />
            ) : (
              <p className="pd-lead no-print">You can accept here once VERUS has sent you this proposal.</p>
            )
          }
        />
        {proposal.status === "sent" && price !== null ? <AcceptBar build={proposal.build_tier ? BUILD_TIER_INFO[proposal.build_tier].label : "Your build"} price={formatMoney(price)} start={first && first.amount < price ? formatMoney(first.amount) : null} /> : null}
      </div>
    </OwnerZone>
  );
}
