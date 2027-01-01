import { notFound, redirect } from "next/navigation";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";

/** The address in emails sent before Stage 70, and in every notice since: opens that conversation in the inbox. */
export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const { data, error } = await (await createClient()).from("assistant_conversations").select("id, org_id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) notFound();
  redirect(`/conversations?view=all&open=${encodeURIComponent((data.org_id as string | null) ?? `chat:${data.id}`)}`);
}
