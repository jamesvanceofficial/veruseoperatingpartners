import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { requireMarketing } from "@/modules/marketingOps/load";
import { businessUrl } from "@/modules/organizations/tabs";
import { createClient } from "@/shared/supabase/server";

/** A lead is part of its business page now. Old links, in emails too, keep working. */
export default async function OldLeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMarketing();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { data, error } = await (await createClient()).from("leads").select("org_id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  redirect(businessUrl(data.org_id as string, "assessment"));
}
