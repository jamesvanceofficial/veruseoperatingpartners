import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { getOpportunityById } from "@/modules/opportunities/data";
import { businessUrl } from "@/modules/organizations/tabs";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";

/** The pipeline record is part of the business page now. Old links keep working. */
export default async function OldPipelinePage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const record = isUuid(id) ? await getOpportunityById(await createClient(), id) : null;
  if (!record) notFound();
  redirect(businessUrl(record.org_id, "next"));
}
