import { connection } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { getQuestionsForType } from "@/modules/assessments/data";
import { ScanScreen } from "@/modules/assessments/ScanScreen";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Free Business Assessment: Find Your Bottleneck | VERUS",
  description: "Free Business Assessment: twenty questions, about four minutes. Get a score out of 100 and the three bottlenecks holding your company back. No call required.",
  path: "/scan",
});

// Public, unauthenticated — reads go through the admin client since RLS
// on assessment_questions/categories is scoped `to authenticated` only.
export default async function ScanPage() {
  // Stage 53 — read the questions per request, not baked in at build time, so a new question set never needs a rebuild to show up.
  await connection();
  return <ScanScreen questions={await getQuestionsForType(createAdminClient(), "quick_scan")} />;
}
