import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { getAccount } from "@/modules/marketingOps/meta/client";
import { readMetaKey } from "@/modules/marketingOps/secret";
import { getMarketingSettings } from "@/modules/marketingOps/settings";

/** Stage 54 — "Test connection": reads the ad account's name with the saved key. Changes nothing at Meta. */
export async function POST() {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;
  const admin = createAdminClient();
  try {
    const key = await readMetaKey(admin);
    if (!key) return NextResponse.json({ error: "No access key is saved yet. Save one under Settings > Integrations first." }, { status: 409 });
    const account = await getAccount(key, (await getMarketingSettings(admin)).meta_ad_account_id);
    return NextResponse.json({ data: { name: account.name, currency: account.currency, timeZone: account.timezone_name } });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "The test couldn't be run. Try again." }, { status: 502 });
  }
}
