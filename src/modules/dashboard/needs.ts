// Server-only. "Needs you today" (Stage 70): v_needs for what concerns a business, and the setup that is off.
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
import { mapPage, readPage, type Paged } from "@/shared/paging";

export type NeedKind = "call" | "reply" | "payment" | "ticket" | "followup" | "review" | "lead" | "proposal" | "task" | "unbilled" | "flag";
export type NeedRow = { id: string; kind: NeedKind; org_id: string | null; name: string; ref: string | null; at: string | null; extra: string | null };
export type Need = { id: string; step: string; line: string; /** Shown after the line, as a date and time. */ at?: string | null; button: string; href: string };

/** Pure. One thing that waits, as a sentence and a button that opens the exact place. */
export function needWords(n: NeedRow): Need {
  const page = (section?: Parameters<typeof businessUrl>[1]) => (n.org_id ? businessUrl(n.org_id, section) : "/crm-pipeline");
  const make = (step: string, line: string, button: string, href: string, at?: string | null): Need => ({ id: n.id, step, line, button, href, at });
  switch (n.kind) {
    case "call": return make("Acquisitions", `You have a call with ${n.name} today.`, "Open the call", `/meetings/${n.ref}`, n.at);
    case "reply": return make("Acquisitions", `${n.name} is waiting for a reply.`, "Reply", `/conversations?open=${encodeURIComponent(n.ref ?? "")}`, n.at);
    case "payment": return make("Clients", `${n.name} has a late payment.`, "See the payments", page("payments"));
    case "ticket": return make("Clients", `${n.name}'s support request is late for a reply: ${n.extra}`, "Open the request", `/support-tickets/${n.ref}`, n.at);
    case "followup": return make("Marketing", `A follow-up ${n.extra} to ${n.name} is waiting for your approval.`, "Read and approve", page("follow-up"));
    case "review": return make("Acquisitions", `${n.name} needs your review before anything is sent to them.`, "Review", page("next"));
    case "lead": return make("Acquisitions", n.extra === "2" ? `${n.name} finished the assessment and has no call booked.` : `${n.name} is a new lead with no call booked.`, "Open the lead", page("next"));
    case "proposal": return make("Acquisitions", `${n.name} opened the proposal and hasn't answered.`, "Follow up", page("next"), n.at);
    case "task": return make("Delivery", `Task ${n.extra === "late" ? "overdue" : "due today"}: ${n.name}`, "Open the task", `/tasks/${n.ref}/edit`);
    case "unbilled": return make("Clients", `${n.name} is a client, and no payment is set up for them.`, "Open Billing", `/subscriptions?q=${encodeURIComponent(n.name)}`);
    case "flag": return make("Marketing", [n.name, n.extra].filter(Boolean).join(". "), "Open Marketing", "/marketing");
  }
}

export async function listNeeds(admin: SupabaseClient, page: number): Promise<Paged<Need>> {
  const paged = await readPage<NeedRow>(() => admin.from("v_needs").select("id, kind, org_id, name, ref, at, extra", { count: "exact" }).order("rank").order("at", { nullsFirst: false }).order("id"), page);
  return mapPage(paged, paged.rows.map(needWords));
}

/** Setup that is off or broken. Integrations open for the owner alone, so staff aren't sent there. */
export async function listSetup(admin: SupabaseClient, owner: boolean): Promise<Need[]> {
  const settings = await getAssistantSettings(admin);
  const [model, twilio, textOff, callsOff, marketing, plans, campaigns, meta, stripe, issues] = await Promise.all([
    getModel(admin), readTwilio(admin), textNotReady(admin, settings), callsNotReady(admin), getMarketingSettings(admin), listPlans(admin),
    admin.from("outreach_campaigns").select("id, name, outreach_steps(id), outreach_enrollments(id)").limit(1, { referencedTable: "outreach_steps" }).limit(1, { referencedTable: "outreach_enrollments" }),
    getSyncState(admin), getRecentSyncRuns(admin), getDataQualityIssues(admin),
  ]);
  if (campaigns.error) throw campaigns.error;
  const written = (campaigns.data as unknown as { id: string; name: string; outreach_steps: unknown[]; outreach_enrollments: unknown[] }[]).filter((c) => c.outreach_steps.length && !c.outreach_enrollments.length);
  const off = plans.filter((p) => !p.on_at);
  const connect = "/settings/integrations";
  const list: (Need | false)[] = [
    owner && !model && { id: "model", step: "Setup", line: "The AI key is missing, so the assistant can't answer, draft or write follow-ups.", button: "Add the key", href: connect },
    owner && !twilio && { id: "twilio", step: "Setup", line: "Twilio isn't connected, so calls and texts are off.", button: "Connect Twilio", href: connect },
    owner && Boolean(twilio) && Boolean(textOff) && { id: "texts", step: "Setup", line: `Texts are off. ${textOff}`, button: "Open Integrations", href: connect },
    owner && Boolean(twilio) && Boolean(callsOff) && { id: "calls", step: "Setup", line: callsOff!, button: "Finish phone calls", href: connect },
    owner && !marketing.meta_key_saved_at && { id: "meta", step: "Setup", line: "The Facebook ads key is missing, so ad spend and results don't show.", button: "Add the key", href: connect },
    off.length > 0 && { id: "plans", step: "Marketing", line: off.length === plans.length ? "Your follow-up plans are paused, so nobody is followed up by itself." : `The follow-up plan "${off[0].name}" is paused.`, button: "Open Follow-ups", href: "/marketing/follow-ups" },
    written.length > 0 && { id: "outreach", step: "Marketing", line: written.length === 1 ? `The outreach campaign "${written[0].name}" is written and has nobody to send to.` : `${written.length} outreach campaigns are written and have nobody to send to.`, button: "Add prospects", href: "/marketing/outreach" },
    stripe[0]?.status === "error" && { id: "stripe-sync", step: "Setup", line: "The last reading of Stripe failed, so payments may be out of date.", button: "Open Stripe", href: "/subscriptions/stripe" },
    Boolean(meta.lastError) && { id: "meta-sync", step: "Setup", line: "The last reading of Facebook ads failed.", button: "Open Ads", href: "/marketing/campaigns" },
    issues.unmatchedSubscriptions.length > 0 && { id: "unmatched", step: "Clients", line: `${issues.unmatchedSubscriptions.length === 1 ? "One Stripe subscription isn't" : `${issues.unmatchedSubscriptions.length} Stripe subscriptions aren't`} linked to a client yet.`, button: "Link them", href: "/subscriptions/stripe" },
    issues.suspectedDuplicates.length > 0 && { id: "duplicates", step: "Clients", line: "A service may be counted twice, once from Stripe and once by hand.", button: "Open Billing", href: "/subscriptions" },
  ];
  return list.filter((n): n is Need => Boolean(n));
}

export type TodayNumbers = { open: number; steps: Record<string, number>; closed: number; builds: number; clients: number; ads: number };
/** Counted by the database. `from`: the first moment of this month. */
export async function getTodayNumbers(db: SupabaseClient, from: string): Promise<TodayNumbers> {
  const { data, error } = await db.rpc("fn_today", { p_from: from });
  if (error) throw error;
  return data as TodayNumbers;
}
