import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { listAssessments } from "@/modules/assessments/data";
import { AssessmentListTable } from "@/modules/assessments/AssessmentListTable";
import { LinkButton } from "@/shared/ui/LinkButton";
import { EmptyState } from "@/shared/ui/EmptyState";

export default async function OrganizationAssessmentsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const rows = await listAssessments(supabase, { orgId: id });

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canCreate = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Assessments</h2>
        {canCreate ? (
          <LinkButton href={`/business-assessments/new?org_id=${id}`} variant="primary">
            Start new assessment
          </LinkButton>
        ) : null}
      </div>

      {rows.length === 0 ? (
        <EmptyState title="No assessments yet" description="No Free Assessment or Full Assessment has been run for this organization." />
      ) : (
        <AssessmentListTable rows={rows} showOrgColumn={false} />
      )}
    </div>
  );
}
