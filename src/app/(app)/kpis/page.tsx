import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { requireStaffPage } from "@/shared/session";

export default async function KpisPage() {
  await requireStaffPage();
  return (
    <PageShell title="KPIs" subtitle="The numbers VERUS and its clients are measured by.">
      <EmptyState title="Not built yet" description="A place to define each KPI, record its value every week or month, and see the trend per company." actionLabel="Back to the dashboard" actionHref="/dashboard" />
    </PageShell>
  );
}
