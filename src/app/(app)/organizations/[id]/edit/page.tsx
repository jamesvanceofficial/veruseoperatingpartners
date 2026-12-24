import { notFound } from "next/navigation";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { getOrganizationById, listStaffProfiles, listOrgOptions } from "@/modules/organizations/data";
import { OrganizationForm } from "@/modules/organizations/OrganizationForm";

export default async function EditOrganizationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const org = await getOrganizationById(supabase, id);
  if (!org) notFound();

  await requireStaffPage();

  const [staffOptions, orgOptions] = await Promise.all([listStaffProfiles(supabase), listOrgOptions(supabase, id)]);

  return <OrganizationForm mode="edit" organization={org} staffOptions={staffOptions} orgOptions={orgOptions} />;
}
