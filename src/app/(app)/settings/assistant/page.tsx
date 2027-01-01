import type { Metadata } from "next";
import { spentToday } from "@/modules/assistant/limits";
import { listModels, readModelKey } from "@/modules/assistant/model";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { textNotReady } from "@/modules/assistant/texts";
import { getWords } from "@/modules/callScript/data";
import { WordsForm } from "@/modules/callScript/ui/WordsForm";
import { AssistantSettingsForm } from "@/modules/assistant/ui/AssistantSettingsForm";
import { requireAdminPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { LinkButton } from "@/shared/ui/LinkButton";
import { PageShell } from "@/shared/ui/PageShell";
import { Stat } from "@/shared/ui/Stat";

export const metadata: Metadata = { title: "Assistant | COMPASS", robots: { index: false } };

/** Stage 67 — the owner only. */
export default async function AssistantSettingsPage() {
  await requireAdminPage();
  const admin = createAdminClient();
  const [settings, key, today, words] = await Promise.all([getAssistantSettings(admin), readModelKey(admin), spentToday(admin), getWords(admin)]);
  const [models, textProblem] = await Promise.all([key ? listModels(key).catch(() => []) : [], textNotReady(admin, settings)]);
  return (
    <PageShell title="Assistant" subtitle="It answers people who came to you, and books them onto a call." actions={<><LinkButton href="#call-script">Call script</LinkButton><LinkButton href="/settings/integrations">{key ? "Integrations" : "Add the AI model key"}</LinkButton></>}>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="AI model cost today" value={`$${today.cost.toFixed(2)}`} hint={`Limit $${settings.daily_cost_cap.toFixed(2)}`} />
        <Stat label="Messages today" value={today.messages} hint={`Limit ${settings.daily_message_cap}`} />
      </div>
      <AssistantSettingsForm settings={settings} models={models} hasKey={Boolean(key)} textProblem={textProblem} repliesWork={Boolean(settings.reply_address_ok_at)} />
      <WordsForm words={words} />
    </PageShell>
  );
}
