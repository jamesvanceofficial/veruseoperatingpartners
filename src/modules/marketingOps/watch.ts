// Pure. The watch-list rules (Stage 54). Each returns what is wrong right
// now; watchRun.ts opens, emails and clears the flags.
import type { AutomationSettings } from "../automation/settings";
import { FOLLOW_UP_STAGES } from "../opportunities/moves";
import { FUNNEL_STEPS, type StepCounts } from "./funnel";
import { nextFollowUp } from "./leadStatus";
import type { MarketingLead } from "./types";

export type Rule = "ad_no_leads" | "ad_costly_leads" | "funnel_drop" | "lead_not_booked" | "meta_sync";
/** `key` identifies the item: the owner is emailed once for it. */
export type Finding = { key: string; rule: Rule; title: string; detail: string; leadId?: string };

export type WatchedAd = { id: string; name: string; status: string | null; spend: number; leads: number };

const usd = (n: number) => `$${n.toFixed(2).replace(/\.00$/, "")}`;
const running = (ad: WatchedAd) => ad.status === "ACTIVE";

/** Running ads that have spent the limit without one lead. Pausing the ad clears it. */
export function adsWithoutLeads(ads: WatchedAd[], limit: number): Finding[] {
  return ads
    .filter((a) => running(a) && a.leads === 0 && a.spend >= limit)
    .map((a) => ({ key: `ad_no_leads:${a.id}`, rule: "ad_no_leads", title: `"${a.name}" has no leads`, detail: `This ad has spent ${usd(a.spend)} without a single lead, so pause it in Ads Manager or replace its picture and headline.` }));
}

const MIN_LEADS = 5;

/** Running ads whose cost per lead is more than double the average of all ads, once that average rests on at least five leads. */
export function costlyAds(ads: WatchedAd[]): Finding[] {
  const leads = ads.reduce((s, a) => s + a.leads, 0);
  if (leads < MIN_LEADS) return [];
  const average = ads.reduce((s, a) => s + a.spend, 0) / leads;
  return ads
    .filter((a) => running(a) && a.leads > 0 && a.spend / a.leads > 2 * average)
    .map((a) => ({
      key: `ad_costly_leads:${a.id}`,
      rule: "ad_costly_leads",
      title: `"${a.name}" is expensive`,
      detail: `Each lead from this ad costs ${usd(a.spend / a.leads)} against an average of ${usd(average)}, so move its budget to a cheaper ad.`,
    }));
}

const MIN_PEOPLE = 20;
const pct = (n: number) => `${Math.round(n * 100)}%`;

/** Steps whose conversion is half or less of the week before, with at least 20 people at the step before in both weeks. */
export function funnelDrops(current: StepCounts, previous: StepCounts): Finding[] {
  return FUNNEL_STEPS.slice(1).flatMap(({ step, label }, i) => {
    const before = FUNNEL_STEPS[i];
    const [nowBase, thenBase] = [current[before.step] ?? 0, previous[before.step] ?? 0];
    if (nowBase < MIN_PEOPLE || thenBase < MIN_PEOPLE) return [];
    const [now, then] = [(current[step] ?? 0) / nowBase, (previous[step] ?? 0) / thenBase];
    if (then === 0 || now > then / 2) return [];
    return [
      {
        key: `funnel_drop:${step}`,
        rule: "funnel_drop" as const,
        title: `Fewer people reach "${label}"`,
        detail: `Only ${pct(now)} went from "${before.label}" to "${label}" in the last 7 days, down from ${pct(then)} the week before, so go through that step yourself on a phone and check that it works.`,
      },
    ];
  });
}

/** Leads who finished the assessment, haven't booked in time, and have no follow-up email sent or on its way. */
export function leadsNotBooked(leads: MarketingLead[], s: AutomationSettings, hours: number, now: number): Finding[] {
  return leads.flatMap((l) => {
    if (!l.assessment || l.bookings.length > 0 || l.hasNewer || l.reviewReason || (l.stage && !FOLLOW_UP_STAGES.includes(l.stage))) return [];
    if (now < Date.parse(l.assessment.completedAt) + hours * 60 * 60_000) return [];
    const covered = l.emails.some((e) => e.kind.startsWith("followup_") && ["queued", "sending", "sent"].includes(e.status)) || nextFollowUp(l, s, now) !== null;
    if (covered) return [];
    const why = l.stopped ? "they asked for no more follow-up email" : !s.followup_enabled ? "follow-up is off in Settings" : "no follow-up email is on its way";
    return [
      {
        key: `lead_not_booked:${l.id}`,
        rule: "lead_not_booked" as const,
        leadId: l.id,
        title: `${l.name}, ${l.company} hasn't booked`,
        detail: `They finished the assessment more than ${hours} hours ago and ${why}, so call them${l.phone ? ` on ${l.phone}` : ""} or move their deal to the stage it is really at.`,
      },
    ];
  });
}

/** `runs`: finished Meta syncs, newest first. */
export function syncFailing(runs: { status: string; error: string | null }[]): Finding[] {
  if (runs.length < 2 || runs.slice(0, 2).some((r) => r.status !== "error")) return [];
  return [
    {
      key: "meta_sync",
      rule: "meta_sync",
      title: "Facebook ad figures have stopped updating",
      detail: `The last two syncs failed (${(runs[0].error ?? "no reason given").replace(/[.\s]+$/, "")}), so open Settings, Marketing and press Test connection.`,
    },
  ];
}
