"use client";

import { SaveSelect } from "@/shared/ui/SaveSelect";
import { PRIORITY_LABELS, STATUS_LABELS } from "./labels";
import { TICKET_PRIORITIES, TICKET_STATUSES, type TicketPriority, type TicketStatus } from "./types";

/** Staff-only status, priority and assignment. Each one saves as soon as it's changed. */
export function TicketControls({ ticketId, status, priority, assignedTo, staffOptions }: { ticketId: string; status: TicketStatus; priority: TicketPriority; assignedTo: string | null; staffOptions: { id: string; name: string }[] }) {
  const url = `/api/support-tickets/${ticketId}`;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      <div className="flex flex-col gap-1.5">
        <span className="section-label">Status</span>
        <SaveSelect label="Status" value={status} url={url} body={(next) => ({ status: next })} options={TICKET_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] }))} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="section-label">Priority</span>
        <SaveSelect label="Priority" value={priority} url={url} body={(next) => ({ priority: next })} options={TICKET_PRIORITIES.map((value) => ({ value, label: PRIORITY_LABELS[value] }))} />
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="section-label">Assigned to</span>
        <SaveSelect label="Assigned to" value={assignedTo ?? ""} url={url} body={(next) => ({ assignedTo: next || null })} options={[{ value: "", label: "Unassigned" }, ...staffOptions.map((s) => ({ value: s.id, label: s.name }))]} />
      </div>
    </div>
  );
}
