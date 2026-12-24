import { PageShell } from "@/shared/ui/PageShell";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { getOrganizationById, listStaffProfiles, listOrgOptions } from "@/modules/organizations/data";
import { listProjectOptions } from "@/modules/projects/data";
import { TaskForm } from "@/modules/tasks/TaskForm";

export default async function NewTaskPage({ searchParams }: { searchParams: Promise<{ org_id?: string; project_id?: string }> }) {
  const { org_id, project_id } = await searchParams;

  await requireStaffPage();

  const supabase = await createServerSupabase();

  const lockedOrg = org_id ? await getOrganizationById(supabase, org_id) : null;
  const [staffOptions, orgOptions, initialProjectOptions] = await Promise.all([
    listStaffProfiles(supabase),
    lockedOrg ? Promise.resolve([]) : listOrgOptions(supabase),
    lockedOrg ? listProjectOptions(supabase, lockedOrg.id) : Promise.resolve([]),
  ]);

  return (
    <PageShell title="New task" subtitle={lockedOrg ? `Add a task for ${lockedOrg.name}.` : "Add a task."}>
      <TaskForm
        mode="create"
        orgOptions={orgOptions}
        lockedOrg={lockedOrg ? { id: lockedOrg.id, name: lockedOrg.name } : undefined}
        staffOptions={staffOptions}
        initialProjectOptions={initialProjectOptions}
        defaultProjectId={project_id}
      />
    </PageShell>
  );
}
