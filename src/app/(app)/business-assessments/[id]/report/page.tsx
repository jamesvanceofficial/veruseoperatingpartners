import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { reportIsForClient } from "@/modules/clientPortal/rules";
import { getViewer } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { getAssessmentById, getAssessmentReport, getBands } from "@/modules/assessments/data";
import { ClientReportView } from "@/modules/assessments/ClientReportView";
import { PrintButton } from "@/shared/ui/PrintButton";

/**
 * The client-facing document — distinct from the internal admin screen
 * at /business-assessments/[id]. No overrides, no Save/Delete, nothing
 * an internal user would need. Full Assessment, completed, only; a client
 * login gets only its own company's, and only once released.
 */
export default async function ClientReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { staff, clientOrgId } = await getViewer();
  if (!staff && !clientOrgId) notFound();
  // The database refuses clients these tables, so their one released report is read for them, after the check below.
  const supabase = staff ? await createServerSupabase() : createAdminClient();

  const assessment = await getAssessmentById(supabase, id);
  if (!assessment) notFound();
  if (assessment.assessment_type !== "full" || assessment.status !== "completed") notFound();
  if (!staff && !reportIsForClient(assessment, clientOrgId!)) notFound();

  const [report, bands, conductedByResult] = await Promise.all([
    getAssessmentReport(supabase, id),
    getBands(supabase),
    assessment.conducted_by ? supabase.from("profiles").select("full_name").eq("id", assessment.conducted_by).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (!report) notFound();

  const preparedByName = (conductedByResult.data as { full_name: string | null } | null)?.full_name ?? "James Vance";

  return (
    <div className="flex flex-1 flex-col">
      <div className="no-print sticky top-[61px] z-10 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hairline)] bg-[var(--ground)] px-4 py-2 sm:px-6">
        <Link href={staff ? `/business-assessments/${id}` : "/dashboard"} className="back-link">
          {staff ? "← Back to internal view" : "← Home"}
        </Link>
        <PrintButton>Download PDF</PrintButton>
      </div>

      <div className="mx-auto w-full max-w-[1000px] px-4 py-6 sm:px-6">
        <ClientReportView report={report} bands={bands} preparedByName={preparedByName} />
      </div>
    </div>
  );
}
