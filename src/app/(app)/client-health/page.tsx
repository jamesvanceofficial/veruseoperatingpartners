import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { requireStaffPage } from "@/shared/session";

export default async function ClientHealthPage() {
  await requireStaffPage();
  return (
    <PageShell title="Client Health" subtitle="How each client is doing, at a glance.">
      <EmptyState title="Not built yet" description="A score per client worked out from tickets, tasks, payments and usage, with a history." actionLabel="Back to the dashboard" actionHref="/dashboard" />
    </PageShell>
  );
}
