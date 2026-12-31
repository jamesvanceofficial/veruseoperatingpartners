import { PageShell } from "@/shared/ui/PageShell";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { AutomationSettingsForm } from "@/modules/automation/AutomationSettingsForm";
import { listDaysOff, type DayOff } from "@/modules/automation/daysOff";
import { DaysOffPanel } from "@/modules/automation/DaysOffPanel";
import { dateIn } from "@/modules/automation/time";
import { getAutomationSettings, type AutomationSettings } from "@/modules/automation/settings";
import { getSyncState, type SyncState } from "@/modules/marketingOps/data";
import { getMarketingSettings, listCampaignChoices, type CampaignChoice, type MarketingSettings } from "@/modules/marketingOps/settings";
import { getOutreachSettings, type OutreachLimits } from "@/modules/outreach/settings";
import { OutreachSettingsForm } from "@/modules/outreach/ui/OutreachSettingsForm";
import { createAdminClient } from "@/shared/supabase/admin";
import { listLines } from "@/modules/finance/data";
import { BusinessLinesPanel } from "@/modules/finance/ui/controls";
import { MarketingSettingsForm } from "@/modules/marketingOps/ui/MarketingSettingsForm";

export default async function SettingsPage() {
  await requireStaffPage();
  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : { status: "not_configured" as const };
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  let automation: AutomationSettings | null = null;
  let daysOff: DayOff[] = [];
  if (canEdit) {
    try {
      const supabase = await createServerSupabase();
      const loaded = await getAutomationSettings(supabase);
      daysOff = await listDaysOff(supabase, dateIn(new Date(), loaded.booking_time_zone));
      automation = loaded;
    } catch {
      // The Stage 50/51 migrations haven't been run: the rest of Settings still works.
    }
  }

  let marketing: { settings: MarketingSettings; campaigns: CampaignChoice[]; sync: SyncState } | null = null;
  if (canEdit) {
    try {
      const supabase = await createServerSupabase();
      const [settings, sync] = await Promise.all([getMarketingSettings(supabase), getSyncState(supabase)]);
      marketing = { settings, sync, campaigns: await listCampaignChoices(supabase, settings.meta_ad_account_id) };
    } catch {
      // The Stage 54 migration hasn't been run: the rest of Settings still works.
    }
  }

  // Stage 64 — the owner's own: how fast outreach may go, and when it stops itself.
  let outreach: OutreachLimits | null = null;
  let finance: Awaited<ReturnType<typeof listLines>> | null = null;
  if (profileResult.status === "ok" && profileResult.profile.role === "verus_admin") {
    try {
      outreach = await getOutreachSettings(await createServerSupabase());
    } catch {
      // The Stage 64 migration hasn't been run: the rest of Settings still works.
    }
    try {
      finance = await listLines(createAdminClient());
    } catch {
      // The Stage 65 migration hasn't been run: the rest of Settings still works.
    }
  }

  return (
    <PageShell title="Settings" subtitle="Email, calls, proposals, Facebook ads and business lines.">
      {automation ? <AutomationSettingsForm settings={automation} /> : null}
      {automation ? <DaysOffPanel days={daysOff} /> : null}
      {marketing ? <MarketingSettingsForm settings={marketing.settings} campaigns={marketing.campaigns} lastSync={marketing.sync.lastSuccessAt} lastError={marketing.sync.lastError} /> : null}
      {outreach ? <OutreachSettingsForm settings={outreach} /> : null}
      {finance ? <BusinessLinesPanel lines={finance.lines} products={finance.products} /> : null}
    </PageShell>
  );
}
