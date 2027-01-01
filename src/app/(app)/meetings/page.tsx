import { ClientMeetings } from "@/modules/clientPortal/screens";
import { listMeetings } from "@/modules/meetings/data";
import { MEETING_TYPE_LABELS, MEETING_TYPES } from "@/modules/meetings/labels";
import { MeetingListTable } from "@/modules/meetings/MeetingListTable";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { LinkButton } from "@/shared/ui/LinkButton";

export default async function CallsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { clientOrgId } = await getViewer();
  if (clientOrgId) return <ClientMeetings orgId={clientOrgId} />;
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const paged = await loadList("meetings", () => listMeetings(supabase, { orgId: params.org, type: params.type, q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Calls" subtitle="Booked calls and meetings, the newest first." actions={<LinkButton href="/meetings/new" variant="primary">Schedule a call</LinkButton>}>
      <ListScreen
        path="/meetings"
        params={params}
        keep={["org"]}
        filters={[{ name: "type", label: "Type", all: "Every type", options: MEETING_TYPES.map((v) => ({ value: v, label: MEETING_TYPE_LABELS[v] })) }]}
        paged={paged}
        empty={{ title: "No calls yet", description: "A call shows here as soon as someone books one.", actionLabel: "Schedule a call", actionHref: "/meetings/new" }}
      >
        <MeetingListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
