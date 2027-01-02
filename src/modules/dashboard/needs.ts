// Server-only. "Do next" on the Dashboard (Stage 72): v_needs for what concerns a business, and the setup that is off.
import type { SupabaseClient } from "@supabase/supabase-js";
import { getModel } from "@/modules/assistant/model";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { textNotReady } from "@/modules/assistant/texts";
import { readTwilio } from "@/modules/assistant/twilio";
import { callsNotReady } from "@/modules/calls/calls";
import { listPlans } from "@/modules/followups/data";
import { getSyncState } from "@/modules/marketingOps/data";
import { getMarketingSettings } from "@/modules/marketingOps/settings";
import { businessUrl } from "@/modules/organizations/tabs";
import { getDataQualityIssues, getRecentSyncRuns } from "@/modules/stripe/data";
import { formatMoney } from "@/shared/format";
import { formatPhone } from "@/shared/phone";
import { countOf, mapPage, readPage, type Paged } from "@/shared/paging";

export type NeedKind = "call" | "callback" | "reply" | "payment" | "ticket" | "followup" | "review" | "list" | "lead" | "proposal" | "task" | "unbilled" | "flag";
export type NeedRow = { id: string; rank: number; kind: NeedKind; org_id: string | null; name: string; ref: string | null; at: string | null; extra: string | null; /** Leads and call backs only. */ phone?: string | null; score?: number | null; /** What hurts, in their words. */ hurts?: string | null };
/** `line`: one sentence. `why`: the reason, in muted text, followed by `at` as a date and time. */
export type Need = { id: string; /** Where it stands in the order: what moves money soonest comes first. */ rank: number; line: string; why: string; at?: string | null; /** None: there is nothing in COMPASS to open. */ button?: string; href?: string };

/** Pure. One thing that waits, as a sentence, a reason, and a button that opens the exact place. */
export function needWords(n: NeedRow): Need {
  const page = (section?: Parameters<typeof businessUrl>[1]) => (n.org_id ? businessUrl(n.org_id, section) : "/crm-pipeline");
  const make = (line: string, why: string, button: string, href: string, at?: string | null): Need => ({ id: n.id, rank: n.rank, line, why, button, href, at });
  const call = n.phone ? `Call ${formatPhone(n.phone)}` : "Open the call script";
  const hurts = n.hurts ? `What hurts: ${n.hurts.length > 120 ? `${n.hurts.slice(0, 117).trimEnd()}...` : n.hurts}${/[.!?]$/.test(n.hurts) && n.hurts.length <= 120 ? "" : "."} ` : "";
  switch (n.kind) {
    case "call": return make(`You have a call with ${n.name} today.`, "Booked for", n.org_id ? "Open the call script" : "Open the call", n.org_id ? page("script") : `/meetings/${n.ref}`, n.at);
    case "callback": return make(`Call ${n.name} back.`, `${hurts}You agreed on`, call, n.extra === "prospect" ? `/marketing/outreach/prospects/${n.ref}/call` : page("script"), n.at);
    case "reply": return make(`${n.name} is waiting for a reply.`, "They wrote", "Reply", `/conversations?open=${encodeURIComponent(n.ref ?? "")}`, n.at);
    case "payment": return make(`${n.name} has a late payment${n.extra ? ` of ${n.extra.replace(/\.00$/, "")}` : ""}.`, "It was due", "See the payments", page("payments"), n.at);
    case "ticket": return make(`${n.name}'s support request is late for a reply.`, `${n.extra}. An answer was due`, "Open the request", `/support-tickets/${n.ref}`, n.at);
    case "followup": return make(`A follow-up ${n.extra} to ${n.name} is waiting for your approval.`, "It was due", "Read and approve", page("follow-up"), n.at);
    case "review": return make(`${n.name} needs your review.`, "Nothing is sent to them until you decide. They came in", "Review", page("next"), n.at);
    case "list": {
      const [people, state] = (n.extra ?? "").split(":");
      const [who, ...rest] = n.name.split(": ");
      const count = `${Number(people).toLocaleString("en-US")} ${people === "1" ? "person" : "people"}`;
      return make(state === "more" ? `${who} added people to the list ${rest.join(": ")}, ${count} now.` : `New list from ${who}: ${rest.join(": ")}, ${count}.`, "Nothing is sent to them until you decide. Last added", "Review list", `/marketing/outreach/lists/${n.ref}`, n.at);
    }
    case "lead": return make(`Call ${n.name}.`, n.extra === "2" ? `${hurts}They finished the assessment${n.score === null || n.score === undefined ? "" : ` with ${n.score} of 100`} and have no call booked. They came in` : `${hurts}A new lead with no call booked. They came in`, call, page("script"), n.at);
    case "proposal": return make(`${n.name} opened the proposal and hasn't answered.`, "They last opened it", "Follow up", page("script"), n.at);
    case "task": return make(`Finish the task: ${n.name}`, n.extra === "late" ? "It is overdue." : "It is due today.", "Open the task", `/tasks/${n.ref}/edit`);
    case "unbilled": return make(`Set up billing for ${n.name}.`, "They are a client with no payment set up.", "Open Billing", `/subscriptions?q=${encodeURIComponent(n.name)}`);
    case "flag": return make(`${n.name}.`, n.extra || "Marketing noticed this by itself.", "Open Marketing", "/marketing");
  }
}

/** The order is the database's: a call or reply today, leads to call, approvals, opened proposals, late money, then the rest. */
export async function listNeeds(admin: SupabaseClient, page: number): Promise<Paged<Need>> {
  const paged = await readPage<NeedRow>(() => admin.from("v_needs").select("id, rank, kind, org_id, name, ref, at, extra", { count: "exact" }).order("rank").order("sort", { nullsFirst: false }).order("id"), page);
  const callable = paged.rows.filter((r) => (r.kind === "lead" || r.kind === "callback") && r.org_id).map((r) => r.org_id!);
  const { data, error } = callable.length ? await admin.from("v_businesses").select("org_id, phone, score, hurts").in("org_id", callable).order("org_id") : { data: [], error: null };
  if (error) throw error;
  const cold = paged.rows.filter((r) => r.kind === "callback" && r.extra === "prospect").map((r) => r.ref!);
  const people = cold.length ? await admin.from("outreach_prospects").select("id, phone").in("id", cold) : { data: [], error: null };
  if (people.error) throw people.error;
  const numbers = new Map((people.data ?? []).map((p) => [p.id as string, p.phone as string | null]));
  const of = new Map((data ?? []).map((b) => [b.org_id as string, b]));
  return mapPage(paged, paged.rows.map((r) => needWords({ ...r, phone: of.get(r.org_id ?? "")?.phone ?? numbers.get(r.ref ?? "") ?? null, score: of.get(r.org_id ?? "")?.score ?? null, hurts: of.get(r.org_id ?? "")?.hurts ?? null })));
}

export const NEXT_MAX = 7;
/** Late money from subscriptions belongs with the late payments of the same rank. */
export const LATE_RANK = 6;
/** Pure. At most seven things, best first. `setup` comes after everything a person is waiting for; a full disk is second at the latest, since it can stop everything. */
export function doNext(needs: Pick<Paged<Need>, "rows" | "total">, late: Need | null, setup: Need[], disk: Need | null = null): { shown: Need[]; more: number } {
  const all = [...needs.rows.filter((n) => n.rank <= LATE_RANK), ...(late ? [late] : []), ...needs.rows.filter((n) => n.rank > LATE_RANK), ...setup];
  if (disk) all.splice(1, 0, disk);
  const shown = all.slice(0, NEXT_MAX);
  return { shown, more: needs.total + (late ? 1 : 0) + (disk ? 1 : 0) + setup.length - shown.length };
}

/** Pure. Subscriptions whose last payment failed, as one thing to do with the total. */
export const lateSubscriptions = (late: { count: number; monthly: number }, lineId?: string): Need | null =>
  late.count ? { id: "past-due", rank: LATE_RANK, line: `${late.count === 1 ? "One subscription is" : `${late.count} subscriptions are`} past due, ${formatMoney(late.monthly)} a month in total.`, why: "Their last payment didn't go through.", button: "See who", href: lineId ? `/finance/clients?tab=${lineId}` : "/finance/clients" } : null;

/** Setup that is off or broken. Integrations open for the owner alone, so staff aren't sent there. */
/** `noCosts`: the owner has entered no bills. */
export async function listSetup(admin: SupabaseClient, owner: boolean, noCosts = false): Promise<Need[]> {
  const settings = await getAssistantSettings(admin);
  const [model, twilio, textOff, callsOff, marketing, plans, campaigns, meta, stripe, issues, prospects] = await Promise.all([
    getModel(admin), readTwilio(admin), textNotReady(admin, settings), callsNotReady(admin), getMarketingSettings(admin), listPlans(admin),
    admin.from("outreach_campaigns").select("id, name, outreach_steps(id), outreach_enrollments(id)").limit(1, { referencedTable: "outreach_steps" }).limit(1, { referencedTable: "outreach_enrollments" }),
    getSyncState(admin), getRecentSyncRuns(admin), getDataQualityIssues(admin),
    countOf(admin.from("outreach_prospects").select("id", { count: "exact", head: true }).is("merged_into", null)),
  ]);
  if (campaigns.error) throw campaigns.error;
  const written = (campaigns.data as unknown as { id: string; name: string; outreach_steps: unknown[]; outreach_enrollments: unknown[] }[]).filter((c) => c.outreach_steps.length && !c.outreach_enrollments.length);
  const off = plans.filter((p) => !p.on_at);
  const connect = "/settings/integrations";
  const item = (id: string, line: string, why: string, button: string, href: string): Need => ({ id, rank: 20, line, why, button, href });
  const list: (Need | false)[] = [
    off.length > 0 && (off.length === plans.length ? item("plans", "Turn on your follow-up plans.", "They are paused, so nobody is followed up by itself.", "Open Follow-ups", "/marketing/follow-ups") : item("plans", `Turn on the follow-up plan "${off[0].name}".`, "It is paused.", "Open Follow-ups", "/marketing/follow-ups")),
    stripe[0]?.status === "error" && item("stripe-sync", "The last reading of Stripe failed.", "Payments may be out of date.", "Open Stripe", "/subscriptions/stripe"),
    Boolean(meta.lastError) && item("meta-sync", "The last reading of Facebook ads failed.", "Ad spend may be out of date.", "Open Ads", "/marketing/campaigns"),
    issues.unmatchedSubscriptions.length > 0 && item("unmatched", issues.unmatchedSubscriptions.length === 1 ? "Link one Stripe subscription to its client." : `Link ${issues.unmatchedSubscriptions.length} Stripe subscriptions to their clients.`, "Until then they count for no client.", "Link them", "/subscriptions/stripe"),
    issues.suspectedDuplicates.length > 0 && item("duplicates", "A service may be counted twice.", "Once from Stripe and once by hand.", "Open Billing", "/subscriptions"),
    owner && !model && item("model", "Add the AI key.", "Without it the assistant can't answer, draft or write follow-ups.", "Add the key", connect),
    owner && !twilio && item("twilio", "Connect Twilio.", "Without it calls and texts from COMPASS are off.", "Connect Twilio", connect),
    owner && Boolean(twilio) && Boolean(textOff) && item("texts", "Get texts working.", textOff ?? "", "Open Integrations", connect),
    owner && Boolean(twilio) && Boolean(callsOff) && item("calls", "Finish setting up phone calls.", callsOff ?? "", "Finish phone calls", connect),
    owner && !marketing.meta_key_saved_at && item("meta", "Add the Facebook ads key.", "Without it ad spend and results don't show.", "Add the key", connect),
    noCosts && item("costs", "Enter your regular bills.", "Without them COMPASS can't work out your profit.", "Enter them", "/finance/costs"),
    written.length > 0
      ? item("outreach", written.length === 1 ? `Add prospects to the outreach campaign "${written[0].name}".` : `Add prospects to ${written.length} outreach campaigns.`, "The emails are written and there is nobody to send them to.", "Add prospects", "/marketing/outreach")
      : !prospects && item("outreach", "Add prospects to Outreach.", "There is nobody to write to yet.", "Add prospects", "/marketing/outreach"),
  ];
  return list.filter((n): n is Need => Boolean(n));
}

export type TodayNumbers = { open: number; /** Started the form and did not finish. Not among the open leads. */ started: number; steps: Record<string, number>; closed: number; builds: number; clients: number; ads: number };
/** Counted by the database. `from`: the first moment of this month. */
export async function getTodayNumbers(db: SupabaseClient, from: string): Promise<TodayNumbers> {
  const { data, error } = await db.rpc("fn_today", { p_from: from });
  if (error) throw error;
  return data as TodayNumbers;
}
