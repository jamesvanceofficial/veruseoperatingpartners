import { ClientProjects } from "@/modules/clientPortal/screens";
import { listProjects } from "@/modules/projects/data";
import { PROJECT_STATUS_LABELS, PROJECT_STATUSES } from "@/modules/projects/labels";
import { ProjectListTable } from "@/modules/projects/ProjectListTable";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { LinkButton } from "@/shared/ui/LinkButton";

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { clientOrgId } = await getViewer();
  if (clientOrgId) return <ClientProjects orgId={clientOrgId} />;
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const paged = await loadList("projects", () => listProjects(supabase, { orgId: params.org, status: params.status, q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Projects" subtitle="The work in progress for every client." actions={<LinkButton href="/projects/new" variant="primary">New project</LinkButton>}>
      <ListScreen
        path="/projects"
        params={params}
        keep={["org"]}
        filters={[{ name: "status", label: "Status", all: "Every status", options: PROJECT_STATUSES.map((v) => ({ value: v, label: PROJECT_STATUS_LABELS[v] })) }]}
        paged={paged}
        empty={{ title: "No projects yet", description: "Make them from a build with one click, or add one by hand.", actionLabel: "New project", actionHref: "/projects/new" }}
      >
        <ProjectListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
