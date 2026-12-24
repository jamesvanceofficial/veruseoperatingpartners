import { PageShell } from "@/shared/ui/PageShell";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { getOrganizationById, listOrgOptions } from "@/modules/organizations/data";
import { NewAssessmentForm } from "@/modules/assessments/NewAssessmentForm";

export default async function NewAssessmentPage({ searchParams }: { searchParams: Promise<{ org_id?: string }> }) {
  const { org_id } = await searchParams;

  await requireStaffPage();

  const supabase = await createServerSupabase();
  const lockedOrg = org_id ? await getOrganizationById(supabase, org_id) : null;
  const orgOptions = lockedOrg ? [] : await listOrgOptions(supabase);

  return (
    <PageShell title="New assessment" subtitle={lockedOrg ? `Start an assessment for ${lockedOrg.name}.` : "Start a Free Assessment or Full Assessment."}>
      <NewAssessmentForm orgOptions={orgOptions} lockedOrg={lockedOrg ? { id: lockedOrg.id, name: lockedOrg.name } : undefined} />
    </PageShell>
  );
}
