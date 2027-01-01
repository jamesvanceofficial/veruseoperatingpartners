import { AssessmentListTable } from "@/modules/assessments/AssessmentListTable";
import { listAssessments } from "@/modules/assessments/data";
import { ASSESSMENT_STATUS_LABELS, ASSESSMENT_STATUSES, ASSESSMENT_TYPE_LABELS, ASSESSMENT_TYPES } from "@/modules/assessments/labels";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { LinkButton } from "@/shared/ui/LinkButton";

export default async function AssessmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const paged = await loadList("business-assessments", () => listAssessments(supabase, { orgId: params.org, type: params.type, status: params.status, q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Assessments" subtitle="Every free assessment and full Business Assessment, newest first." actions={<LinkButton href="/business-assessments/new" variant="primary">New assessment</LinkButton>}>
      <ListScreen
        path="/business-assessments"
        params={params}
        keep={["org"]}
        filters={[{ name: "type", label: "Type", all: "Every type", options: ASSESSMENT_TYPES.map((v) => ({ value: v, label: ASSESSMENT_TYPE_LABELS[v] })) }, { name: "status", label: "Status", all: "Every status", options: ASSESSMENT_STATUSES.map((v) => ({ value: v, label: ASSESSMENT_STATUS_LABELS[v] })) }]}
        paged={paged}
        empty={{ title: "No assessments yet", description: "They show here as people finish the free assessment on the website." }}
      >
        <AssessmentListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
