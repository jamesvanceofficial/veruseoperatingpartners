import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { requireStaffPage } from "@/shared/session";

export default async function SopLibraryPage() {
  await requireStaffPage();
  return (
    <PageShell title="SOP Library" subtitle="VERUS's own master procedures.">
      <EmptyState title="Not built yet" description="A library to write, version and search procedures, and copy one into a client's build." actionLabel="Back to the dashboard" actionHref="/dashboard" />
    </PageShell>
  );
}
