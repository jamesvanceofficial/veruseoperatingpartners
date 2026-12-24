import { after, NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { runMarketingJob } from "@/modules/marketingOps/scheduler";
import { saveMetaKey } from "@/modules/marketingOps/secret";
import { getMarketingSettings, listCampaignChoices, parseMarketingSettings } from "@/modules/marketingOps/settings";

/** Stage 54 — saves the Marketing settings, then syncs so the change shows without waiting for the hour. The access key goes in and never comes back out. */
export async function PATCH(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;
  const parsed = parseMarketingSettings((await request.json().catch(() => null)) ?? {});
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const { accountId, spend, hours, key, ticked } = parsed.value;

  const admin = createAdminClient();
  try {
    const before = await getMarketingSettings(admin);
    const newAccount = before.meta_ad_account_id !== accountId;
    const { error } = await admin
      .from("marketing_settings")
      .update({ meta_ad_account_id: accountId, watch_spend_dollars: spend, watch_booking_hours: hours, ...(newAccount ? { meta_account_name: null, meta_currency: null, meta_time_zone: null } : {}) })
      .eq("id", 1);
    if (error) throw error;
    if (key) await saveMetaKey(admin, key);
    if (ticked && !newAccount) {
      const chosen = new Set(ticked);
      for (const c of await listCampaignChoices(admin, accountId)) {
        if (c.included === chosen.has(c.id)) continue;
        const { error: tickError } = await admin.from("meta_campaigns").update({ included_override: chosen.has(c.id) }).eq("id", c.id);
        if (tickError) throw tickError;
      }
    }
    after(() => runMarketingJob("manual"));
    return NextResponse.json({ data: { syncing: Boolean(key || before.meta_key_saved_at) } });
  } catch (err) {
    console.error("[marketing] settings not saved:", (err as { message?: string })?.message ?? "unknown error");
    return NextResponse.json({ error: "The settings didn't save. Try again." }, { status: 500 });
  }
}
