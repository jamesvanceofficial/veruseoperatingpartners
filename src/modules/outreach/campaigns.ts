// Server-only. The campaigns: their emails, who is in them, and starting and stopping them.
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminContact } from "@/modules/automation/email";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { knownAddresses } from "./importer";
import { NOT_SET_UP, type OutreachProvider } from "./provider";
import { fillIn, isDone, outreachFooter, stepProblem, stepsProblem } from "./rules";
import { recordEvent, unsubscribeHeaders } from "./state";
import type { Campaign, Figures, Prospect, Step } from "./types";

/** Safe to show as is. */
export class OutreachError extends Error {}

export async function getCampaign(db: SupabaseClient, id: string): Promise<{ campaign: Campaign; steps: Step[] } | null> {
  const [{ data: campaign, error }, { data: steps, error: stepError }] = await Promise.all([db.from("outreach_campaigns").select("*").eq("id", id).maybeSingle(), db.from("outreach_steps").select("*").eq("campaign_id", id).order("number", { ascending: true })]);
  if (error ?? stepError) throw error ?? stepError;
  return campaign ? { campaign: campaign as Campaign, steps: (steps ?? []) as Step[] } : null;
}

export async function listCampaigns(db: SupabaseClient): Promise<Campaign[]> {
  const { data, error } = await db.from("outreach_campaigns").select("*").order("created_at", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Campaign[];
}

export async function getFigures(db: SupabaseClient): Promise<Figures[]> {
  const { data, error } = await db.rpc("fn_outreach_figures");
  if (error) throw error;
  return (data ?? []) as Figures[];
}

export async function saveSteps(admin: SupabaseClient, campaignId: string, input: { name?: string; steps: { number: number; day_offset: number; subject: string; body: string }[] }): Promise<void> {
  const found = await getCampaign(admin, campaignId);
  if (!found) throw new OutreachError("That campaign is no longer there. Reload the page.");
  const merged = found.steps.map((s) => ({ ...s, ...input.steps.find((n) => n.number === s.number) }));
  for (const s of merged) {
    const problem = stepProblem(s);
    if (problem) throw new OutreachError(`Email ${s.number}: ${problem}`);
  }
  const order = stepsProblem(merged);
  if (order) throw new OutreachError(order);
  if (input.name !== undefined) {
    const name = input.name.replace(/\s+/g, " ").trim().slice(0, 80);
    if (!name) throw new OutreachError("The campaign needs a name.");
    const { error } = await admin.from("outreach_campaigns").update({ name }).eq("id", campaignId);
    if (error) throw error;
  }
  for (const s of merged) {
    const { error } = await admin.from("outreach_steps").update({ subject: s.subject.trim(), body: s.body.trim(), day_offset: s.day_offset, updated_at: new Date().toISOString() }).eq("id", s.id);
    if (error) throw error;
  }
}

type Person = Pick<Prospect, "id" | "email" | "not_a_fit_at" | "replied_at" | "opted_in_at" | "unsubscribed_at" | "bounced_at" | "complained_at">;
const PERSON = "id, email, not_a_fit_at, replied_at, opted_in_at, unsubscribed_at, bounced_at, complained_at";

type Who = { prospectIds: string[] } | { listId: string };
export const PHONE_ONLY = "with a phone number only, for the Call list";
/** Who would get a campaign's emails, and who is left out: nobody without an address, and anyone who is in a campaign already, has answered, or has become a lead or been stopped since. */
async function sortForCampaign(admin: SupabaseClient, campaignId: string, who: Who): Promise<{ ready: string[]; left: Record<string, number> }> {
  const campaign = (await getCampaign(admin, campaignId))?.campaign;
  if (!campaign) throw new OutreachError("That campaign is no longer there. Reload the page.");
  const listId = "listId" in who ? who.listId : null;
  // Adding a list never sends by itself: starting, and starting again, stay the owner's click.
  if (listId && campaign.status === "running") throw new OutreachError("That campaign is running, so its emails would start going out to this list at once. Pause it, add the list, then press Resume.");
  if (listId) {
    const { data: list, error: listError } = await admin.from("outreach_lists").select("archived_at").eq("id", listId).maybeSingle();
    if (listError) throw listError;
    if (!list || list.archived_at) throw new OutreachError(list ? "That list is archived. Bring it back first." : "That list is no longer there. Reload the page.");
  }
  const { data, error } = "listId" in who ? await admin.from("v_list_people").select(PERSON).eq("list_id", who.listId).order("id") : await admin.from("outreach_prospects").select(PERSON).in("id", who.prospectIds).order("id");
  if (error) throw error;
  const people = (data ?? []) as Person[];
  if (!people.length) throw new OutreachError("There is nobody to add.");
  const [known, { data: taken, error: takenError }] = await Promise.all([
    knownAddresses(admin, people.flatMap((p) => p.email ?? [])),
    admin.from("outreach_enrollments").select("id, prospect_id").or(`status.eq.active,campaign_id.eq.${campaignId}`),
  ]);
  if (takenError) throw takenError;
  const busy = new Set((taken ?? []).map((e) => e.prospect_id as string));
  const left: Record<string, number> = {};
  const skip = (why: string, n = 1) => n && (left[why] = (left[why] ?? 0) + n);
  const ready = people.filter((p) => {
    const why = known.get(p.email ?? "");
    if (!p.email) skip(PHONE_ONLY);
    else if (isDone(p)) skip("already answered or stopped");
    else if (why && why !== "prospect") skip("now a lead, client or contact, or on the stop list");
    else if (busy.has(p.id)) skip(BUSY);
    else return true;
    return false;
  });
  return { ready: ready.map((p) => p.id), left };
}
const BUSY = "already in a campaign, or was in this one before";

/** What adding them would do, before anyone confirms it. Changes nothing. */
export async function previewEnroll(admin: SupabaseClient, campaignId: string, who: Who): Promise<{ emailed: number; phoneOnly: number; others: number }> {
  const { ready, left } = await sortForCampaign(admin, campaignId, who);
  const { [PHONE_ONLY]: phoneOnly = 0, ...rest } = left;
  return { emailed: ready.length, phoneOnly, others: Object.values(rest).reduce((n, x) => n + x, 0) };
}

/** Puts prospects in a campaign. Nothing is sent by it. Whoever is left out is counted by reason. */
export async function enroll(admin: SupabaseClient, campaignId: string, who: Who): Promise<{ added: number; left: Record<string, number> }> {
  const { ready, left } = await sortForCampaign(admin, campaignId, who);
  const listId = "listId" in who ? who.listId : null;
  let added = 0;
  for (let i = 0; i < ready.length; i += 500) {
    const part = ready.slice(i, i + 500);
    const { data: n, error: addError } = await admin.rpc("fn_outreach_enroll", { p_campaign: campaignId, p_list: listId, p_prospects: part });
    if (addError) throw addError;
    added += Number(n);
  }
  // Somebody else put them in one just now.
  if (ready.length > added) left[BUSY] = (left[BUSY] ?? 0) + ready.length - added;
  return { added, left };
}

/** Takes someone out. If nothing was sent to them yet it is as if they were never in it. */
export async function takeOut(admin: SupabaseClient, prospectId: string): Promise<void> {
  const { data, error } = await admin.from("outreach_enrollments").select("id, campaign_id, first_sent_at").eq("prospect_id", prospectId).eq("status", "active").maybeSingle();
  if (error) throw error;
  if (!data) throw new OutreachError("They are not in a campaign any more. Reload the page.");
  const { count } = await admin.from("outreach_messages").select("id", { count: "exact", head: true }).eq("enrollment_id", data.id);
  const { error: outError } = count ? await admin.from("outreach_enrollments").update({ status: "stopped", stop_reason: "Taken out by staff" }).eq("id", data.id) : await admin.from("outreach_enrollments").delete().eq("id", data.id);
  if (outError) throw outError;
  await recordEvent(admin, prospectId, data.campaign_id as string, "removed");
}

/** Everything that keeps a campaign from launching or resuming, in words. Empty: it may. */
export async function launchProblems(db: SupabaseClient, campaignId: string, provider: OutreachProvider | null): Promise<string[]> {
  const found = await getCampaign(db, campaignId);
  if (!found) return ["That campaign is no longer there."];
  const { count, error } = await db.from("outreach_enrollments").select("id", { count: "exact", head: true }).eq("campaign_id", campaignId).eq("status", "active");
  if (error) throw error;
  const texts = found.steps.map((s) => ({ s, problem: stepProblem(s) })).find((x) => x.problem);
  return [provider ? null : NOT_SET_UP, found.steps.length ? null : "It has no emails.", texts ? `Email ${texts.s.number}: ${texts.problem}` : stepsProblem(found.steps), count ? null : "Nobody is in it yet. Add prospects first."].filter((p): p is string => p !== null);
}

export async function setCampaign(admin: SupabaseClient, campaignId: string, action: "launch" | "pause" | "resume", by: string, provider: OutreachProvider | null): Promise<void> {
  if (action !== "pause") {
    const [problem] = await launchProblems(admin, campaignId, provider);
    if (problem) throw new OutreachError(problem);
  }
  const at = new Date().toISOString();
  const change = action === "pause" ? { status: "paused", pause_reason: "Paused by you", paused_at: at } : { status: "running", pause_reason: null, paused_at: null, ...(action === "launch" ? { launched_at: at, launched_by: by } : {}) };
  const from = action === "launch" ? "draft" : action === "pause" ? "running" : "paused";
  const { data, error } = await admin.from("outreach_campaigns").update(change).eq("id", campaignId).eq("status", from).select("id");
  if (error) throw error;
  if (!data?.length) throw new OutreachError("The campaign changed in the meantime. Reload the page.");
}

/** What an email will look like. Without a prospect it shows the safe wording used when a name or company is missing. */
export function previewOf(step: Pick<Step, "subject" | "body">, p: Pick<Prospect, "first_name" | "company"> | null): { subject: string; text: string } {
  const who = p ?? { first_name: null, company: null };
  return { subject: fillIn(step.subject, who, ""), text: fillIn(step.body.trim(), who, `${SITE_URL}/go/(their private link)`) + outreachFooter(`${SITE_URL}/unsubscribe/(their private link)`) };
}

/**
 * "Send test to me": to the owner's own address and nobody else, sent the
 * way a prospect's is: same sender, reply address, headers and footer. The links in it are plain ones, so pressing
 * them can't opt in or unsubscribe the prospect whose name it shows.
 */
export async function sendTest(admin: SupabaseClient, step: Pick<Step, "subject" | "body" | "number" | "id">, p: Pick<Prospect, "first_name" | "company"> | null, provider: OutreachProvider | null): Promise<void> {
  const who = p ?? { first_name: null, company: null };
  const text = fillIn(step.body.trim(), who, `${SITE_URL}/scan`) + outreachFooter(`${SITE_URL}/unsubscribe/test`);
  const to = (await adminContact(admin)).email;
  if (!provider || !to) throw new OutreachError(NOT_SET_UP);
  try {
    await provider.send({ to, subject: `Test: ${fillIn(step.subject, who, "")}`, text, replyTo: to, headers: unsubscribeHeaders("test"), idempotencyKey: `outreach-test-${step.id}-${Date.now()}` });
  } catch (err) {
    throw new OutreachError(`The test didn't go out. ${err instanceof Error ? err.message : ""}`.trim());
  }
}
