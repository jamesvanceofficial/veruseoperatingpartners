import { BuildPackageListTable } from "@/modules/buildPackages/BuildPackageListTable";
import { listBuildPackages } from "@/modules/buildPackages/data";
import { BUILD_PACKAGE_STATUS_LABELS, BUILD_PACKAGE_STATUSES } from "@/modules/buildPackages/labels";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";

export default async function BuildsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const paged = await loadList("build-packages", () => listBuildPackages(supabase, { orgId: params.org, status: params.status, q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Builds" subtitle="What each client bought, how far it is and what is paid.">
      <ListScreen
        path="/build-packages"
        params={params}
        keep={["org"]}
        filters={[{ name: "status", label: "Status", all: "Every status", options: BUILD_PACKAGE_STATUSES.map((v) => ({ value: v, label: BUILD_PACKAGE_STATUS_LABELS[v] })) }]}
        paged={paged}
        empty={{ title: "No builds yet", description: "One is made by itself when a client accepts a proposal." }}
      >
        <BuildPackageListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
