// Server-only. Runs the watch-list rules, then opens, emails and clears flags.
import { Resend } from "resend";
import type { SupabaseClient } from "@supabase/supabase-js";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { adminContact, senderAddress } from "@/modules/automation/email";
import { getAutomationSettings } from "@/modules/automation/settings";
import { renderEmail } from "@/modules/automation/templates";
import { dateIn } from "@/modules/automation/time";
import { buildCatalog, tally } from "./attribution";
import { getReport, listLeads } from "./data";
import { countSteps } from "./funnel";
import { addDays } from "./period";
import { getMarketingSettings } from "./settings";
import { adsWithoutLeads, costlyAds, funnelDrops, leadsNotBooked, syncFailing, type Finding, type Rule } from "./watch";

const DAY = 86_400_000;
/** One email per item. A step that halves again, or a sync that breaks again, is news only after this long. */
const EMAIL_AGAIN_AFTER: Partial<Record<Rule, number>> = { funnel_drop: 7 * DAY, meta_sync: DAY };

async function findAll(admin: SupabaseClient, now: Date): Promise<Finding[]> {
  const [settings, automation] = await Promise.all([getMarketingSettings(admin), getAutomationSettings(admin)]);
  const tz = automation.booking_time_zone;
  const today = dateIn(now, tz);

  // Ads are judged from the first day visitors were counted: spend from before then could never show a lead.
  const { data: first, error } = await admin.from("funnel_events").select("occurred_at").order("occurred_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  const since = { from: first ? dateIn(new Date(first.occurred_at as string), tz) : today, to: today };
  const [report, thisWeek, lastWeek, leads, runs] = await Promise.all([
    getReport(admin, since, tz),
    getReport(admin, { from: addDays(today, -6), to: today }, tz),
    getReport(admin, { from: addDays(today, -13), to: addDays(today, -7) }, tz),
    listLeads(admin, { from: null, to: today }, tz),
    admin.from("meta_sync_runs").select("status, error").neq("status", "running").order("started_at", { ascending: false }).limit(2),
  ]);
  if (runs.error) throw runs.error;

  const catalog = buildCatalog(report);
  const counts = tally(report, catalog, since);
  const ads = catalog.fromMeta ? catalog.ads.map((a) => ({ id: a.id, name: a.name, status: a.status, spend: Number(a.spend), leads: counts.by.get(`ad:${a.id}`)?.leads ?? 0 })) : [];
  return [
    ...adsWithoutLeads(ads, settings.watch_spend_dollars),
    ...costlyAds(ads),
    ...funnelDrops(countSteps(thisWeek), countSteps(lastWeek)),
    ...leadsNotBooked(leads, automation, settings.watch_booking_hours, now.getTime()),
    ...(settings.meta_key_saved_at ? syncFailing(runs.data as { status: string; error: string | null }[]) : []),
  ];
}

export async function runWatchList(admin: SupabaseClient): Promise<number> {
  const now = new Date();
  const findings = await findAll(admin, now);
  const { data: open, error } = await admin.from("marketing_flags").select("id, item_key").is("cleared_at", null);
  if (error) throw error;

  const current = new Set(findings.map((f) => f.key));
  const over = (open ?? []).filter((f) => !current.has(f.item_key as string)).map((f) => f.id as string);
  if (over.length) {
    const { error: clearError } = await admin.from("marketing_flags").update({ cleared_at: now.toISOString() }).in("id", over);
    if (clearError) throw clearError;
  }

  const openIds = new Map((open ?? []).map((f) => [f.item_key as string, f.id as string]));
  for (const f of findings) {
    const id = openIds.get(f.key);
    const text = { title: f.title.slice(0, 300), detail: f.detail };
    const { error: saveError } = id
      ? await admin.from("marketing_flags").update(text).eq("id", id)
      : await admin.from("marketing_flags").insert({ item_key: f.key, rule: f.rule, lead_id: f.leadId ?? null, ...text });
    if (saveError) throw saveError;
  }
  await emailNew(admin, now);
  return findings.length;
}

/** Emails each open flag once. The flag is claimed first, so two runs can't both send it. */
async function emailNew(admin: SupabaseClient, now: Date): Promise<void> {
  const { data, error } = await admin.from("marketing_flags").select("id, item_key, rule, title, detail").is("cleared_at", null).is("emailed_at", null).limit(50);
  if (error) throw error;
  for (const flag of data ?? []) {
    const { data: earlier, error: earlierError } = await admin
      .from("marketing_flags")
      .select("emailed_at")
      .eq("item_key", flag.item_key)
      .not("emailed_at", "is", null)
      .order("emailed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (earlierError) throw earlierError;
    if (earlier) {
      const again = EMAIL_AGAIN_AFTER[flag.rule as Rule];
      if (!again || now.getTime() - Date.parse(earlier.emailed_at as string) < again) continue;
    }
    const { data: claimed } = await admin.from("marketing_flags").update({ emailed_at: now.toISOString(), email_error: null }).eq("id", flag.id).is("emailed_at", null).select("id");
    if (!claimed?.length) continue;
    const failure = await send(admin, flag as { id: string; title: string; detail: string });
    if (failure) {
      console.error(`[marketing] flag email failed: ${failure}`);
      await admin.from("marketing_flags").update({ emailed_at: null, email_error: failure.slice(0, 300) }).eq("id", flag.id);
    }
  }
}

async function send(admin: SupabaseClient, flag: { id: string; title: string; detail: string }): Promise<string | null> {
  const [to, from, apiKey] = [(await adminContact(admin)).email, senderAddress(), process.env.RESEND_API_KEY];
  if (!to || !from || !apiKey) return "Email is not set up on the server";
  const subject = `Watch list: ${flag.title}`.replace(/[\r\n]+/g, " ").slice(0, 200);
  const { html, text } = renderEmail({ subject, body: [`${flag.title}.`, flag.detail], button: { label: "Open Marketing", url: `${SITE_URL}/marketing` } }, null);
  try {
    const { error } = await new Resend(apiKey).emails.send({ from: `"VERUS COMPASS" <${from}>`, to, subject, html, text }, { idempotencyKey: `marketing-flag-${flag.id}` });
    return error?.message ?? null;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
}
