import { ClientTickets } from "@/modules/clientPortal/screens";
import { listStaffOptions, listTickets } from "@/modules/support/data";
import { OPEN_STATUSES, PRIORITY_LABELS, STATUS_LABELS } from "@/modules/support/labels";
import { TicketListTable } from "@/modules/support/TicketListTable";
import { TICKET_PRIORITIES, TICKET_STATUSES, type TicketPriority, type TicketStatus } from "@/modules/support/types";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { LinkButton } from "@/shared/ui/LinkButton";

export default async function SupportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { clientOrgId } = await getViewer();
  if (clientOrgId) return <ClientTickets orgId={clientOrgId} />;
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const status = TICKET_STATUSES.find((s) => s === params.status) as TicketStatus | undefined;
  const priority = TICKET_PRIORITIES.find((p) => p === params.priority) as TicketPriority | undefined;
  const staff = await listStaffOptions(supabase).catch(() => []);
  const paged = await loadList("support-tickets", () => listTickets(supabase, { orgId: params.org, status, statuses: OPEN_STATUSES, priority, assignedTo: params.assigned, q: params.q, page: pageNumber(params.page) }));
  return (
    <PageShell title="Support" subtitle="What clients asked for. The ones closest to their reply time come first." actions={<LinkButton href="/support-tickets/new" variant="primary">New ticket</LinkButton>}>
      <ListScreen
        path="/support-tickets"
        params={params}
        keep={["org"]}
        filters={[{ name: "status", label: "Status", all: "Open tickets", options: TICKET_STATUSES.map((v) => ({ value: v, label: STATUS_LABELS[v] })) }, { name: "priority", label: "Priority", all: "Every priority", options: TICKET_PRIORITIES.map((v) => ({ value: v, label: PRIORITY_LABELS[v] })) }, { name: "assigned", label: "Assigned to", all: "Anyone", options: staff.map((s) => ({ value: s.id, label: s.name })) }]}
        paged={paged}
        empty={{ title: "No open tickets", description: "Nothing is waiting on an answer." }}
      >
        <TicketListTable rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
