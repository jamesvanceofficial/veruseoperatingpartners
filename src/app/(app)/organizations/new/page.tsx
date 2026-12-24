import { PageShell } from "@/shared/ui/PageShell";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { listStaffProfiles, listOrgOptions } from "@/modules/organizations/data";
import { OrganizationForm } from "@/modules/organizations/OrganizationForm";

export default async function NewOrganizationPage() {
  await requireStaffPage();

  const supabase = await createServerSupabase();
  const [staffOptions, orgOptions] = await Promise.all([listStaffProfiles(supabase), listOrgOptions(supabase)]);

  return (
    <PageShell title="New organization" subtitle="Add a company to COMPASS.">
      <OrganizationForm mode="create" staffOptions={staffOptions} orgOptions={orgOptions} />
    </PageShell>
  );
}
