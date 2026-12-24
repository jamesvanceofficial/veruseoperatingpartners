import type { SupabaseClient } from "@supabase/supabase-js";

export type MarketingSettings = {
  meta_ad_account_id: string;
  meta_account_name: string | null;
  meta_currency: string | null;
  meta_time_zone: string | null;
  meta_key_saved_at: string | null;
  watch_spend_dollars: number;
  watch_booking_hours: number;
  tracking_started_at: string;
};

export async function getMarketingSettings(supabase: SupabaseClient): Promise<MarketingSettings> {
  const { data, error } = await supabase
    .from("marketing_settings")
    .select("meta_ad_account_id, meta_account_name, meta_currency, meta_time_zone, meta_key_saved_at, watch_spend_dollars, watch_booking_hours, tracking_started_at")
    .eq("id", 1)
    .single();
  if (error) throw error;
  return { ...data, watch_spend_dollars: Number(data.watch_spend_dollars) } as MarketingSettings;
}

export type CampaignChoice = { id: string; name: string; status: string | null; included: boolean };

export async function listCampaignChoices(supabase: SupabaseClient, accountId: string): Promise<CampaignChoice[]> {
  const { data, error } = await supabase.from("meta_campaigns").select("id, name, status, included").eq("account_id", accountId).order("name").limit(1000);
  if (error) throw error;
  return (data ?? []) as CampaignChoice[];
}

export type SettingsInput = { accountId: string; spend: number; hours: number; key: string | null; ticked: string[] | null };

/** Checks the settings form. Returns clean values, or a sentence the form can show as is. */
export function parseMarketingSettings(body: Record<string, unknown>): { ok: true; value: SettingsInput } | { ok: false; error: string } {
  const accountId = String(body.meta_ad_account_id ?? "").trim().replace(/^act_/i, "");
  if (!/^\d{5,20}$/.test(accountId)) return { ok: false, error: "The ad account ID is a number, for example 1234567890." };
  const spend = Number(body.watch_spend_dollars);
  if (!Number.isFinite(spend) || spend < 1 || spend > 100_000) return { ok: false, error: "The spend limit must be from $1 to $100,000." };
  const hours = Number(body.watch_booking_hours);
  if (!Number.isInteger(hours) || hours < 1 || hours > 336) return { ok: false, error: "The booking wait must be a whole number of hours from 1 to 336." };
  const key = String(body.meta_access_key ?? "").trim();
  if (key && !/^[A-Za-z0-9_|.-]{20,1000}$/.test(key)) return { ok: false, error: "That doesn't look like a Meta access key. Copy the whole key, with no spaces." };
  const ticked = Array.isArray(body.campaigns) ? body.campaigns.map(String) : null;
  return { ok: true, value: { accountId, spend: Math.round(spend * 100) / 100, hours, key: key || null, ticked } };
}
