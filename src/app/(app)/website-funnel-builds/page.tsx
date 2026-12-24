import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { requireStaffPage } from "@/shared/session";

export default async function WebsiteFunnelBuildsPage() {
  await requireStaffPage();
  return (
    <PageShell title="Website & Funnel Builds" subtitle="Websites and funnels VERUS builds for clients.">
      <EmptyState title="Not built yet" description="A record per site or funnel with its pages, domain, status and launch checklist." actionLabel="Back to the dashboard" actionHref="/dashboard" />
    </PageShell>
  );
}
