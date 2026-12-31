import { notFound } from "next/navigation";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { getThread } from "@/modules/assistant/staff";
import { Thread } from "@/modules/assistant/ui/Thread";
import { businessUrl } from "@/modules/organizations/tabs";
import { requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Conversation" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  const [thread, settings] = await Promise.all([getThread(await createClient(), id), getAssistantSettings(createAdminClient())]);
  if (!thread) notFound();
  const { lead, org_id } = thread.conversation;
  return (
    <PageShell title={lead ? lead.full_name : "Website visitor"} subtitle={lead ? lead.company_name : "They haven't given their details yet."} actions={org_id ? <LinkButton href={businessUrl(org_id)}>Open the business page</LinkButton> : null}>
      <Card>
        <Thread thread={thread} assistant={settings.name} markAsRead />
      </Card>
    </PageShell>
  );
}
