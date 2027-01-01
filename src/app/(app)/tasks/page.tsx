import { BUILD_TIER_INFO } from "@/modules/assessments/buildTiers";
import { listBuildPackages } from "@/modules/buildPackages/data";
import { listTasks } from "@/modules/tasks/data";
import { TaskListTable } from "@/modules/tasks/TaskListTable";
import { getSessionUser, requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { LinkButton } from "@/shared/ui/LinkButton";

export default async function TasksPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const user = await getSessionUser();
  const builds = await listBuildPackages(supabase).then((b) => b.rows, () => []);
  const paged = await loadList("tasks", () => listTasks(supabase, { orgId: params.org, buildPackageId: params.buildPackage, assigneeId: params.mine === "1" ? user?.id : undefined, overdue: params.overdue === "1", q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Tasks" subtitle="Everything to do, the earliest due date first." actions={<LinkButton href="/tasks/new" variant="primary">New task</LinkButton>}>
      <ListScreen
        path="/tasks"
        params={params}
        keep={["org"]}
        filters={[{ name: "mine", label: "Assigned to", all: "Everyone's tasks", options: [{ value: "1", label: "My tasks" }] }, { name: "overdue", label: "Due", all: "Any due date", options: [{ value: "1", label: "Overdue" }] }, { name: "buildPackage", label: "Build", all: "Every build", options: builds.map((b) => ({ value: b.id, label: `${b.orgName}, ${BUILD_TIER_INFO[b.tier].label}` })) }]}
        paged={paged}
        empty={{ title: "No tasks yet", description: "They come with a build's projects, or add one by hand.", actionLabel: "New task", actionHref: "/tasks/new" }}
      >
        <TaskListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
