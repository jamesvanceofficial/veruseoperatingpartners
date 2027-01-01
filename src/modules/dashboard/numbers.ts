// Server-only. The figures on the Dashboard (Stage 72). Each one is read the way its own page reads it, so the two always agree.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getModel } from "@/modules/assistant/model";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { textNotReady } from "@/modules/assistant/texts";
import { loadFinance, type Finance } from "@/modules/finance/data";
import { lastMonths, monthTotals, splitRecurring } from "@/modules/finance/rules";
import { listPlans } from "@/modules/followups/data";
import { buildCatalog, qualifiedFrom, tally } from "@/modules/marketingOps/attribution";
import { getReport } from "@/modules/marketingOps/data";
import { addDays, rangeOf } from "@/modules/marketingOps/period";
import { countThreads } from "@/modules/thread/data";
import { dayBounds } from "@/shared/dayBounds";
import { ownerToday, ownerZone } from "@/shared/ownerTime";

export type FollowUps = { waiting: number; today: number; week: number; call_backs: number; quiet: number; replies: number; due: number; /** Every plan is paused. */ paused: boolean; /** What is off, in sentences. */ off: string[] };

export async function getFollowUps(admin: SupabaseClient): Promise<FollowUps> {
  const today = ownerToday();
  const [plans, settings, model, threads] = await Promise.all([listPlans(admin), getAssistantSettings(admin), getModel(admin), countThreads(admin)]);
  const textOff = await textNotReady(admin, settings);
  const texts = settings.text_on && !textOff;
  const { data, error } = await admin.rpc("fn_followup_outlook", { p_today_end: dayBounds(today, ownerZone()).to, p_week_end: dayBounds(addDays(today, 6), ownerZone()).to, p_texts: texts, p_model: Boolean(model) });
  if (error) throw error;
  const n = data as Pick<FollowUps, "waiting" | "today" | "week" | "call_backs" | "quiet">;
  const on = plans.filter((p) => p.on_at);
  const off = [
    !on.length ? "Plans are paused, so nothing is going out." : on.length < plans.length ? `The plan "${plans.find((p) => !p.on_at)!.name}" is paused.` : null,
    textOff ? "Texts are off until Twilio is connected and approved." : settings.text_on ? null : "Texts are switched off in Settings.",
  ].filter((x): x is string => Boolean(x));
  return { ...n, replies: threads.needs, due: n.waiting + n.today + n.call_backs, paused: !on.length, off };
}

export type LastWeek = { visitors: number; leads: number; qualified: number; from: { name: string; n: number }[] };
export async function getLastWeek(db: SupabaseClient, zone: string): Promise<LastWeek> {
  const range = rangeOf("7", zone);
  const report = await getReport(db, range, zone);
  const catalog = buildCatalog(report);
  const { total } = tally(report, catalog, range);
  return { visitors: total.visitors, leads: total.leads, qualified: total.qualified, from: qualifiedFrom(report, catalog, range) };
}

export type Money = ReturnType<typeof moneyOf>;
/** Pure. The owner's figures out of Finance. */
export function moneyOf(f: Pick<Finance, "today" | "entries" | "recurring" | "lines" | "costs">) {
  const [before, now] = lastMonths(f.today, 2);
  return {
    now, before,
    thisMonth: monthTotals(f.entries, now),
    lastMonth: monthTotals(f.entries, before),
    lines: f.lines.map((l) => ({ id: l.id, name: l.name, lastMonth: monthTotals(f.entries, before, l.id).received })),
    recurring: splitRecurring(f.recurring),
    /** The business line with the most past due, so the button opens the list they are on. */
    lateLine: f.lines.map((l) => ({ id: l.id, n: splitRecurring(f.recurring, l.id).past_due.count })).sort((a, b) => b.n - a.n)[0]?.id,
    noCosts: !f.costs.length,
  };
}
export const getMoney = async (admin: SupabaseClient): Promise<Money> => moneyOf(await loadFinance(admin));
