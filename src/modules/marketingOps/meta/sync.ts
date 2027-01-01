// Server-only. Copies the ad account into the meta_* tables. Reads only.
import type { SupabaseClient } from "@supabase/supabase-js";
import { dateIn, isTimeZone } from "../../automation/time";
import { addDays } from "../period";
import { readMetaKey } from "../secret";
import { getMarketingSettings } from "../settings";
import { getAccount, metaList } from "./client";
import { chunks, dailyRow, isVopName, pointsAtSite, type Insight } from "./parse";

const STATUSES = ["ACTIVE", "PAUSED", "ARCHIVED", "IN_PROCESS", "WITH_ISSUES"];
const AD_STATUSES = [...STATUSES, "CAMPAIGN_PAUSED", "ADSET_PAUSED", "PENDING_REVIEW", "DISAPPROVED", "PREAPPROVED", "PENDING_BILLING_INFO"];
/** Meta keeps correcting recent days, so these are read again every time. */
const REREAD_DAYS = 28;
/** Meta keeps 37 months of daily figures. */
const MAX_HISTORY_DAYS = 36 * 30;

type Campaign = { id: string; name: string; effective_status?: string; created_time?: string };
type Ad = { id: string; name: string; effective_status?: string; campaign_id: string; adset?: { id: string; name: string; effective_status?: string }; conversion_domain?: string; creative?: { thumbnail_url?: string } };
type Stored = { id: string; auto_included: boolean; included: boolean; created_time: string | null; synced_from: string | null; synced_to: string | null };

async function save(admin: SupabaseClient, table: string, rows: Record<string, unknown>[], onConflict = "id", ignoreDuplicates = false): Promise<void> {
  for (let i = 0; i < rows.length; i += 500) {
    const { error } = await admin.from(table).upsert(rows.slice(i, i + 500), { onConflict, ignoreDuplicates });
    if (error) throw new Error(`Saving ${table} failed: ${error.message}`);
  }
}

const uniqueById = <T extends { id: string }>(rows: T[]) => [...new Map(rows.map((r) => [r.id, r])).values()];

/** Null when no key has been saved: there is nothing to sync and nothing has failed. */
export async function runMetaSync(admin: SupabaseClient, trigger: "schedule" | "manual"): Promise<{ campaigns: number; ads: number } | null> {
  if (!(await getMarketingSettings(admin)).meta_key_saved_at) return null;
  const { data: run, error } = await admin.from("meta_sync_runs").insert({ trigger }).select("id").single();
  if (error) throw error;
  const finish = (row: Record<string, unknown>) => admin.from("meta_sync_runs").update({ ...row, finished_at: new Date().toISOString() }).eq("id", run.id);
  try {
    const result = await syncAll(admin);
    await finish({ status: "success", campaigns_synced: result.campaigns, ads_synced: result.ads });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : String((err as { message?: unknown })?.message ?? err);
    await finish({ status: "error", error: message.slice(0, 500) });
    throw new Error(message);
  }
}

async function syncAll(admin: SupabaseClient): Promise<{ campaigns: number; ads: number }> {
  const key = await readMetaKey(admin);
  if (!key) throw new Error("There is no Meta access key. Paste one in Settings.");
  const accountId = (await getMarketingSettings(admin)).meta_ad_account_id;
  const account = await getAccount(key, accountId);
  const { error: accountError } = await admin
    .from("marketing_settings")
    .update({ meta_account_name: account.name, meta_currency: account.currency, meta_time_zone: account.timezone_name })
    .eq("id", 1)
    .eq("meta_ad_account_id", accountId);
  if (accountError) throw accountError;

  const [campaigns, ads] = await Promise.all([
    metaList<Campaign>(key, `act_${accountId}/campaigns`, { fields: "id,name,effective_status,created_time", effective_status: JSON.stringify(STATUSES), limit: 200 }),
    metaList<Ad>(key, `act_${accountId}/ads`, {
      fields: "id,name,effective_status,campaign_id,adset{id,name,effective_status},conversion_domain,creative{thumbnail_url,link_url,object_story_spec,asset_feed_spec}",
      effective_status: JSON.stringify(AD_STATUSES),
      limit: 50,
    }),
  ]);

  const readStored = async () => {
    const { data, error } = await admin.from("meta_campaigns").select("id, auto_included, included, created_time, synced_from, synced_to").eq("account_id", accountId);
    if (error) throw error;
    return (data ?? []) as Stored[];
  };
  // Once a campaign counts as ours it stays ours when its ads are removed; the tick box in Settings has the last word.
  const already = new Set((await readStored()).filter((c) => c.auto_included).map((c) => c.id));
  const ours = new Set(ads.filter(pointsAtSite).map((a) => a.campaign_id));
  const now = new Date();
  await save(
    admin,
    "meta_campaigns",
    campaigns.map((c) => ({ id: c.id, account_id: accountId, name: c.name, status: c.effective_status ?? null, created_time: c.created_time ?? null, auto_included: already.has(c.id) || ours.has(c.id) || isVopName(c.name), last_seen_at: now.toISOString() }))
  );

  // Ad sets, ads and figures are only kept for the campaigns that count.
  const included = (await readStored()).filter((c) => c.included);
  const ids = new Set(included.map((c) => c.id));
  const kept = ads.filter((a) => a.adset && ids.has(a.campaign_id));
  await save(admin, "meta_ad_sets", uniqueById(kept.map((a) => ({ id: a.adset!.id, campaign_id: a.campaign_id, name: a.adset!.name, status: a.adset!.effective_status ?? null }))));
  await save(admin, "meta_ads", kept.map((a) => ({ id: a.id, ad_set_id: a.adset!.id, campaign_id: a.campaign_id, name: a.name, status: a.effective_status ?? null, thumbnail_url: a.creative?.thumbnail_url ?? null })));

  const today = dateIn(now, isTimeZone(account.timezone_name) ? account.timezone_name : "UTC");
  for (const c of included) await syncDaily(admin, key, c, today);
  const { error: nameError } = await admin.rpc("fn_ad_names_from_meta");
  if (nameError) throw nameError;
  return { campaigns: included.length, ads: kept.length };
}

async function syncDaily(admin: SupabaseClient, key: string, c: Stored, today: string): Promise<void> {
  const oldest = addDays(today, -MAX_HISTORY_DAYS);
  // One day early: the campaign's start is in UTC, the days are in the account's zone.
  const born = c.created_time ? addDays(new Date(c.created_time).toISOString().slice(0, 10), -1) : oldest;
  const from = c.synced_to ? addDays(c.synced_to, -REREAD_DAYS) : born > oldest ? born : oldest;
  for (const range of chunks(from, today, 90)) {
    const rows = await metaList<Insight>(key, `${c.id}/insights`, {
      level: "ad",
      time_increment: 1,
      time_range: JSON.stringify(range),
      fields: "ad_id,ad_name,adset_id,adset_name,spend,impressions,clicks,inline_link_clicks,ctr,cpc,actions",
      // Without this, Meta leaves out the spend of archived and deleted ads.
      filtering: JSON.stringify([{ field: "ad.effective_status", operator: "IN", value: [...AD_STATUSES, "DELETED"] }]),
      limit: 500,
    });
    // Ads that are gone from the account still have figures: give them a row, without touching the ones listed above.
    await save(admin, "meta_ad_sets", uniqueById(rows.map((r) => ({ id: r.adset_id, campaign_id: c.id, name: r.adset_name ?? r.adset_id }))), "id", true);
    await save(admin, "meta_ads", uniqueById(rows.map((r) => ({ id: r.ad_id, ad_set_id: r.adset_id, campaign_id: c.id, name: r.ad_name ?? r.ad_id }))), "id", true);
    await save(admin, "meta_ad_daily", rows.map(dailyRow), "ad_id,day");
  }
  const { error } = await admin.from("meta_campaigns").update({ synced_from: c.synced_from ?? from, synced_to: today }).eq("id", c.id);
  if (error) throw error;
}
