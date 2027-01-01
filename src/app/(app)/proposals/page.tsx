import { listProposals } from "@/modules/proposals/data";
import { STATUS_LABELS } from "@/modules/proposals/labels";
import { ProposalListTable } from "@/modules/proposals/ProposalListTable";
import { PROPOSAL_STATUSES } from "@/modules/proposals/types";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";

export default async function ProposalsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const paged = await loadList("proposals", () => listProposals(supabase, { orgId: params.org, status: params.status, q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Proposals" subtitle="What each business was offered, and whether they said yes.">
      <ListScreen
        path="/proposals"
        params={params}
        keep={["org"]}
        filters={[{ name: "status", label: "Status", all: "Every status", options: PROPOSAL_STATUSES.map((v) => ({ value: v, label: STATUS_LABELS[v] })) }]}
        paged={paged}
        empty={{ title: "No proposals yet", description: "Write one from the page of a business that finished its assessment.", actionLabel: "Open the pipeline", actionHref: "/crm-pipeline" }}
      >
        <ProposalListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
