import { notFound } from "next/navigation";
import { PageShell } from "@/shared/ui/PageShell";
import { Card } from "@/shared/ui/Card";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getOrganizationById, listStaffProfiles, listOrgOptions } from "@/modules/organizations/data";
import { getOpportunityById, listContactOptions } from "@/modules/opportunities/data";
import { OpportunityForm } from "@/modules/opportunities/OpportunityForm";

export default async function EditOpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const opportunity = await getOpportunityById(supabase, id);
  if (!opportunity) notFound();
  const org = await getOrganizationById(supabase, opportunity.org_id);

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  if (!canEdit) {
    return (
      <PageShell title="Edit pipeline details" subtitle={org?.name}>
        <Card>
          <p className="text-[14px] text-[var(--muted)]">Only VERUS admins/staff can edit this.</p>
        </Card>
      </PageShell>
    );
  }

  const [staffOptions, orgOptions, initialContactOptions] = await Promise.all([
    listStaffProfiles(supabase),
    listOrgOptions(supabase),
    listContactOptions(supabase, opportunity.org_id),
  ]);

  return (
    <PageShell title="Edit pipeline details" subtitle={org?.name}>
      <OpportunityForm
        mode="edit"
        opportunity={opportunity}
        orgOptions={orgOptions}
        initialContactOptions={initialContactOptions}
        staffOptions={staffOptions}
      />
    </PageShell>
  );
}
