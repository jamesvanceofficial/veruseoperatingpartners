import { requireStaffPage } from "@/shared/session";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { listTickets } from "@/modules/support/data";
import { TicketListTable } from "@/modules/support/TicketListTable";
import { LinkButton } from "@/shared/ui/LinkButton";
import { EmptyState } from "@/shared/ui/EmptyState";

export default async function OrganizationSupportTicketsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const rows = await listTickets(supabase, { orgId: id });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Support Tickets</h2>
        <LinkButton href={`/support-tickets/new?org_id=${id}`} variant="primary">
          New Ticket
        </LinkButton>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No tickets yet" description="Nothing has been opened for this client." />
      ) : (
        <TicketListTable rows={rows} showOrgColumn={false} />
      )}
    </div>
  );
}
