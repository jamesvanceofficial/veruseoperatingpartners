import { redirect } from "next/navigation";
import { getQuestionsForType } from "@/modules/assessments/data";
import { detailsOf, getDraftByLink } from "@/modules/assessments/drafts";
import { ScanScreen } from "@/modules/assessments/ScanScreen";
import { pageMetadata } from "@/modules/marketing/seo";
import { createAdminClient } from "@/shared/supabase/admin";

export const metadata = {
  ...pageMetadata({ title: "Pick Up Your Free Assessment | VERUS", description: "Your answers are saved. Finish your free assessment.", path: "/scan", noindex: true }),
  referrer: "no-referrer" as const,
};

/** Stage 67 — the link in a pick-up email: the questions, with the answers so far. The token is the only credential. */
export default async function ResumeScanPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();
  const draft = await getDraftByLink(admin, token);
  const lead = draft && !draft.finished_at ? await detailsOf(admin, draft) : null;
  if (!draft || !lead) redirect("/scan");
  return <ScanScreen questions={await getQuestionsForType(admin, "quick_scan")} resume={{ lead, progress: { answers: draft.answers, position: draft.position } }} />;
}
