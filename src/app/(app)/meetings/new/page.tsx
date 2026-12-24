import { PageShell } from "@/shared/ui/PageShell";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { getOrganizationById, listStaffProfiles, listOrgOptions } from "@/modules/organizations/data";
import { listContactOptions } from "@/modules/opportunities/data";
import { MeetingForm } from "@/modules/meetings/MeetingForm";

export default async function NewMeetingPage({ searchParams }: { searchParams: Promise<{ org_id?: string }> }) {
  const { org_id } = await searchParams;

  await requireStaffPage();

  const supabase = await createServerSupabase();

  const lockedOrg = org_id ? await getOrganizationById(supabase, org_id) : null;
  const [staffOptions, orgOptions, initialContactOptions] = await Promise.all([
    listStaffProfiles(supabase),
    lockedOrg ? Promise.resolve([]) : listOrgOptions(supabase),
    lockedOrg ? listContactOptions(supabase, lockedOrg.id) : Promise.resolve([]),
  ]);

  return (
    <PageShell title="Schedule a meeting" subtitle={lockedOrg ? `Add a meeting for ${lockedOrg.name}.` : "Add a meeting."}>
      <MeetingForm
        mode="create"
        orgOptions={orgOptions}
        lockedOrg={lockedOrg ? { id: lockedOrg.id, name: lockedOrg.name } : undefined}
        staffOptions={staffOptions}
        initialAttendees={[]}
        initialContactOptions={initialContactOptions}
        initialRelatedOptions={[]}
      />
    </PageShell>
  );
}
