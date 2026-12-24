import { requireStaffPage } from "@/shared/session";
import { notFound } from "next/navigation";
import { EmptyState } from "@/shared/ui/EmptyState";
import { STUB_TAB_LABELS } from "@/modules/organizations/tabs";

export default async function OrganizationStubTabPage({ params }: { params: Promise<{ id: string; tab: string }> }) {
  await requireStaffPage();
  const { id, tab } = await params;
  const label = STUB_TAB_LABELS.get(tab);
  if (!label) notFound();

  return <EmptyState title="Not built yet" description={`${label} for one company hasn't been built.`} actionLabel="Back to the company" actionHref={`/organizations/${id}`} />;
}
