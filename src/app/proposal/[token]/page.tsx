import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/shared/supabase/admin";
import { getProposalByToken } from "@/modules/proposals/data";
import { ProposalDocument } from "@/modules/proposals/ProposalDocument";
import { ProposalAcceptDeclineWidget } from "@/modules/proposals/ProposalAcceptDeclineWidget";
import { OwnerZone } from "@/shared/ui/OwnerZone";
import { loadOwnerZone } from "@/shared/ownerTimeServer";
import { PrintButton } from "@/shared/ui/PrintButton";

export const metadata: Metadata = { title: "Proposal | VERUS", robots: { index: false } };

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

  const zone = await loadOwnerZone();
  let preparedByName: string | null = null;
  if (proposal.prepared_by) {
    const { data } = await admin.from("profiles").select("full_name, email").eq("id", proposal.prepared_by).maybeSingle();
    preparedByName = (data?.full_name as string | undefined) ?? (data?.email as string | undefined) ?? null;
  }

  return (
    <OwnerZone zone={zone}><div className="app client-report flex flex-1 flex-col">
      <div className="no-print sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[var(--ground)] px-4 py-2 sm:px-6">
        <span className="text-[14px] text-[var(--muted)]">Confidential proposal</span>
        <div className="flex items-center gap-4">
          {proposal.status === "sent" ? (
            <a href="#respond" className="text-link inline-flex min-h-11 items-center text-[14px]">
              Accept or decline ↓
            </a>
          ) : null}
          <PrintButton>Download PDF</PrintButton>
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6 px-4 py-6 sm:px-6">
        <ProposalDocument proposal={proposal} preparedByName={preparedByName} />

        {proposal.status === "sent" ? (
          <div id="respond">
            <ProposalAcceptDeclineWidget token={token} />
          </div>
        ) : proposal.status === "accepted" ? (
          <div className="no-print rounded-[var(--radius-sm)] border border-[var(--hairline)] px-4 py-3 text-center text-[14px] text-[var(--muted)]">
            This proposal has been accepted.
          </div>
        ) : proposal.status === "declined" ? (
          <div className="no-print rounded-[var(--radius-sm)] border border-[var(--hairline)] px-4 py-3 text-center text-[14px] text-[var(--muted)]">
            This proposal has been declined.
          </div>
        ) : null}
      </div>
    </div></OwnerZone>
  );
}
