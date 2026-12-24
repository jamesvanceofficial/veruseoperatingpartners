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
import { MarketingSettingsForm } from "@/modules/marketingOps/ui/MarketingSettingsForm";
import { BrandLogoUpload } from "@/modules/settings/BrandLogoUpload";

export default async function SettingsPage() {
  await requireStaffPage();
  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : { status: "not_configured" as const };
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  let logoUrl: string | null = null;
  try {
    const supabase = await createServerSupabase();
    const { data } = await supabase.from("app_settings").select("logo_url").eq("id", 1).maybeSingle();
    logoUrl = data?.logo_url ?? null;
  } catch {
    logoUrl = null;
  }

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

  return (
    <PageShell title="Settings" subtitle="Brand and system configuration for COMPASS.">
      <BrandLogoUpload initialLogoUrl={logoUrl} canEdit={canEdit} />
      {automation ? <AutomationSettingsForm settings={automation} /> : null}
      {automation ? <DaysOffPanel days={daysOff} /> : null}
      {marketing ? <MarketingSettingsForm settings={marketing.settings} campaigns={marketing.campaigns} lastSync={marketing.sync.lastSuccessAt} lastError={marketing.sync.lastError} /> : null}
    </PageShell>
  );
}
