import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { requireStaffPage } from "@/shared/session";

export default async function DocumentsPage() {
  await requireStaffPage();
  return (
    <PageShell title="Documents" subtitle="Files kept against a company, deal or project.">
      <EmptyState title="Not built yet" description="File upload and storage, with each file tied to its company and visible only to the right people." actionLabel="Back to the dashboard" actionHref="/dashboard" />
    </PageShell>
  );
}
