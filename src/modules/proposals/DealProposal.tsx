import type { SupabaseClient } from "@supabase/supabase-js";
import { getDealProposalState } from "./data";
import { GenerateProposalButton, ViewProposalLink } from "./GenerateProposalButton";

/** "Create proposal" for a business in the pipeline, on the meeting page. Staff only: every table behind it is. */
export async function DealProposal({ supabase, opportunityId }: { supabase: SupabaseClient; opportunityId: string }) {
  const state = await getDealProposalState(supabase, opportunityId).catch((err) => {
    console.error("[proposals] state not loaded:", err instanceof Error ? err.message : JSON.stringify(err));
    return null;
  });
  if (!state) return null;
  // A declined proposal leaves room for a new one; any other is the one to work on.
  const current = state.latest && state.latest.status !== "declined" ? state.latest : null;
  if (current) return <ViewProposalLink proposalId={current.id} />;
  if (state.lost) return null;
  if (!state.ready) return <p className="text-[14px] text-[var(--muted)]">A proposal can be created once they finish the free assessment.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <GenerateProposalButton opportunityId={opportunityId} label="Create proposal" />
      {state.latest ? <ViewProposalLink proposalId={state.latest.id} /> : null}
    </div>
  );
}
