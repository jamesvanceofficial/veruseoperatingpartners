// Server-only. What happens to a prospect: they reply, opt in, unsubscribe,
// bounce or report us. Each is recorded once, ends their emails, and (for the
// last three) stops their address for good.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newToken, notifyOwner } from "@/modules/automation/email";
import { isToken, stopAddresses, type StopReason } from "@/modules/automation/leads";
import { renderEmail } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import type { ProviderEvent } from "./provider";
import { formatPhone } from "@/shared/phone";
import { pauseReason, PAUSE_WINDOW, prospectName } from "./rules";
import { getOutreachSettings } from "./settings";
import type { Prospect } from "./types";

type EventKind = "added" | "enrolled" | "removed" | "replied" | "opted_in" | "unsubscribed" | "bounced" | "complained" | "note" | "called" | "do_not_call" | "not_a_fit" | "merged";
const now = () => new Date().toISOString();

export async function recordEvent(admin: SupabaseClient, prospectId: string, campaignId: string | null, kind: EventKind, detail: string | null = null): Promise<void> {
  const { error } = await admin.from("outreach_events").insert({ prospect_id: prospectId, campaign_id: campaignId, kind, detail: detail?.slice(0, 5000) ?? null });
  if (error) throw error;
}

/** A record that was merged into another one leads to that one, unless `asIs`. */
export async function getProspect(admin: SupabaseClient, by: { id: string } | { email: string } | { link_token: string } | { stop_token: string }, asIs = false): Promise<Prospect | null> {
  const [[column, value]] = Object.entries(by);
  const { data, error } = await admin.from("outreach_prospects").select("*").eq(column, value).maybeSingle();
  if (error) throw error;
  const p = (data as Prospect) ?? null;
  return p?.merged_into && !asIs ? getProspect(admin, { id: p.merged_into }) : p;
}

/** Every address of theirs, those of records merged into this one included. */
async function addressesOf(admin: SupabaseClient, p: Prospect): Promise<string[]> {
  const { data, error } = await admin.from("outreach_prospects").select("email").eq("merged_into", p.id);
  if (error) throw error;
  return [p.email, ...(data ?? []).map((x) => x.email as string | null)].filter((e): e is string => Boolean(e));
}

/** The campaign they are in, or were in last: what happens next counts for that one. */
export async function lastCampaign(admin: SupabaseClient, prospectId: string): Promise<{ id: string; name: string; slug: string } | null> {
  const { data, error } = await admin.from("outreach_enrollments").select("campaign_id").eq("prospect_id", prospectId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const { data: campaign, error: campaignError } = await admin.from("outreach_campaigns").select("id, name, slug").eq("id", data.campaign_id).maybeSingle();
  if (campaignError) throw campaignError;
  return (campaign as { id: string; name: string; slug: string }) ?? null;
}

export async function stopSequence(admin: SupabaseClient, prospectId: string, reason: string): Promise<void> {
  const { error } = await admin.from("outreach_enrollments").update({ status: "stopped", stop_reason: reason }).eq("prospect_id", prospectId).eq("status", "active");
  if (error) throw error;
}

/** Marks one thing on a prospect, once. The sequence ends first, so nothing slips out if a later step fails. False: it was already marked. */
export async function mark(admin: SupabaseClient, p: Prospect, column: "not_a_fit_at" | "replied_at" | "opted_in_at" | "unsubscribed_at" | "bounced_at" | "complained_at", reason: string, stop: StopReason | null): Promise<boolean> {
  await stopSequence(admin, p.id, reason);
  // A bounce is about the one address; anything they asked for is about them.
  if (stop) await stopAddresses(admin, stop === "bounced" ? [p.email ?? ""] : await addressesOf(admin, p), stop);
  const { data, error } = await admin.from("outreach_prospects").update({ [column]: now() }).eq("id", p.id).is(column, null).select("id");
  if (error) throw error;
  return Boolean(data?.length);
}

/** They wrote back. `text` is their reply, when we have it. Every reply is kept; only the first one marks them. */
export async function markReplied(admin: SupabaseClient, p: Prospect, text: string | null, tellOwner: boolean): Promise<void> {
  const campaign = await lastCampaign(admin, p.id);
  const first = await mark(admin, p, "replied_at", "They replied", null);
  if (!first && !text) return;
  await recordEvent(admin, p.id, campaign?.id ?? null, "replied", text);
  if (!tellOwner) return;
  const subject = `Reply from ${prospectName(p)}${p.company ? `, ${p.company}` : ""}`;
  const { html, text: plain } = renderEmail({ subject, body: ["A prospect replied. Their outreach emails have stopped.", text ?? ""].filter(Boolean), facts: [["Email", p.email ?? "Not on file"], ["Phone", p.phone ? formatPhone(p.phone) : "Not on file"], ["Campaign", campaign?.name ?? "None"]], button: { label: "Open the prospect", url: `${SITE_URL}/marketing/outreach/prospects/${p.id}` } }, null);
  const failure = await notifyOwner(admin, `outreach-reply-${p.id}-${Date.now()}`, { subject, html, text: plain });
  if (failure) console.error(`[outreach] reply notice not sent: ${failure}`);
}

/** The unsubscribe link and the mail app's own button. False for a link we don't know. */
export async function unsubscribe(admin: SupabaseClient, token: string): Promise<boolean> {
  if (!isToken(token)) return false;
  const p = await getProspect(admin, { stop_token: token });
  if (!p) return false;
  await unsubscribeProspect(admin, p);
  return true;
}
export async function unsubscribeProspect(admin: SupabaseClient, p: Prospect): Promise<void> {
  const campaign = await lastCampaign(admin, p.id);
  if (await mark(admin, p, "unsubscribed_at", "They unsubscribed", "asked")) await recordEvent(admin, p.id, campaign?.id ?? null, "unsubscribed");
}

/** Pauses a running campaign whose last sends bounce or are reported too often, and tells the owner. */
export async function checkPause(admin: SupabaseClient, campaignId: string): Promise<string | null> {
  // limit: the rule is about the latest sends only.
  const settings = await getOutreachSettings(admin);
  const { data, error } = await admin.from("outreach_messages").select("bounced_at, complained_at, sent_at").eq("campaign_id", campaignId).not("sent_at", "is", null).order("sent_at", { ascending: false }).limit(PAUSE_WINDOW);
  if (error) throw error;
  const reason = pauseReason((data ?? []).map((m) => ({ bounced: Boolean(m.bounced_at), complained: Boolean(m.complained_at) })), settings);
  if (!reason) return null;
  const { data: paused, error: pauseError } = await admin.from("outreach_campaigns").update({ status: "paused", pause_reason: `Paused automatically. ${reason}`, paused_at: now() }).eq("id", campaignId).eq("status", "running").select("name");
  if (pauseError) throw pauseError;
  if (!paused?.length) return null;
  const subject = `Outreach campaign paused: ${paused[0].name}`;
  const { html, text } = renderEmail({ subject, body: [`COMPASS paused "${paused[0].name}". ${reason}`, "Nothing more goes out from it until you resume it."], button: { label: "Open Outreach", url: `${SITE_URL}/marketing/outreach` } }, null);
  const failure = await notifyOwner(admin, `outreach-paused-${campaignId}-${Date.now()}`, { subject, html, text });
  if (failure) console.error(`[outreach] pause notice not sent: ${failure}`);
  return reason;
}

/** What the email service reported. An event about an email or address that isn't ours is ignored. */
export async function handleEvents(admin: SupabaseClient, events: ProviderEvent[]): Promise<void> {
  for (const e of events) {
    if (e.type === "replied" || e.type === "unsubscribed") {
      const p = await getProspect(admin, { email: e.email.trim().toLowerCase() });
      if (!p) continue;
      if (e.type === "replied") await markReplied(admin, p, e.text, true);
      else await unsubscribeProspect(admin, p);
      continue;
    }
    const { data: m, error } = await admin.from("outreach_messages").select("id, prospect_id, campaign_id").eq("provider_id", e.providerId).maybeSingle();
    if (error) throw error;
    if (!m) continue;
    const column = e.type === "delivered" ? "delivered_at" : e.type === "bounced" ? "bounced_at" : "complained_at";
    // A full mailbox isn't a dead one: the email service tries those again itself.
    if (e.type === "bounced" && !e.permanent) continue;
    const { data: fresh, error: saveError } = await admin.from("outreach_messages").update({ [column]: now() }).eq("id", m.id).is(column, null).select("id");
    if (saveError) throw saveError;
    if (e.type === "delivered") continue;
    const p = await getProspect(admin, { id: m.prospect_id as string }, e.type === "bounced");
    if (p) {
      const first = await mark(admin, p, column as "bounced_at" | "complained_at", e.type === "bounced" ? "Their address bounced" : "They reported it as spam", e.type === "bounced" ? "bounced" : "complained");
      if (first) await recordEvent(admin, p.id, m.campaign_id as string, e.type, e.type === "bounced" ? e.detail : null);
    }
    if (fresh?.length) await checkPause(admin, m.campaign_id as string);
  }
}

// ---------- their private link ----------

/** Set by /go/<token>/<email number> and read when a form is sent. Never seen by the page or by an ad tag. */
export const PROSPECT_COOKIE = "verus_ref";

export type ProspectRef = { prospect: Prospect; campaign: { id: string; name: string; slug: string } | null; step: string | null; /** The list that led to this, which a lead made from it belongs to. */ listId?: string | null };

/** The list that put them in the campaign they were in last, else the first one they were on. */
export async function listOf(admin: SupabaseClient, prospectId: string): Promise<string | null> {
  const { data: put, error } = await admin.from("outreach_enrollments").select("list_id").eq("prospect_id", prospectId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  if (put?.list_id) return put.list_id as string;
  const { data: on, error: onError } = await admin.from("outreach_list_members").select("list_id").eq("prospect_id", prospectId).order("added_at").order("list_id").limit(1).maybeSingle();
  if (onError) throw onError;
  return (on?.list_id as string) ?? null;
}
export type Touch = { first_source: string; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; utm_content: string | null };

export async function readRef(admin: SupabaseClient, value: string | null | undefined): Promise<ProspectRef | null> {
  const [token, step] = (value ?? "").split(".");
  if (!isToken(token)) return null;
  const prospect = await getProspect(admin, { link_token: token });
  return prospect ? { prospect, campaign: await lastCampaign(admin, prospect.id), listId: await listOf(admin, prospect.id), step: /^[1-9]$/.test(step ?? "") ? step : null } : null;
}

/** For a public form: a link that can't be read must never fail someone's request. */
export async function readRefQuietly(admin: SupabaseClient, request: Request): Promise<ProspectRef | null> {
  try {
    const value = (request.headers.get("cookie") ?? "").split(/;\s*/).find((c) => c.startsWith(`${PROSPECT_COOKIE}=`))?.slice(PROSPECT_COOKIE.length + 1);
    return value ? await readRef(admin, value) : null;
  } catch (err) {
    console.error("[outreach] link not read:", err instanceof Error ? err.message : JSON.stringify(err));
    return null;
  }
}

export const touchOf = (ref: ProspectRef): Touch => ({ first_source: "Outreach", utm_source: "outreach", utm_medium: "email", utm_campaign: ref.campaign?.slug ?? null, utm_content: ref.step ? `email-${ref.step}` : null });

/** They sent a form from their link: the emails stop, and the prospect and the lead know each other. */
export async function optIn(admin: SupabaseClient, ref: ProspectRef, lead: { id: string; person_id?: string | null }): Promise<void> {
  const { prospect } = ref;
  const { error } = await admin.from("outreach_prospects").update({ lead_id: lead.id }).eq("id", prospect.id);
  if (error) throw error;
  const first = await mark(admin, prospect, "opted_in_at", "They sent a form", null);
  if (first) await recordEvent(admin, prospect.id, ref.campaign?.id ?? null, "opted_in");
  // The Marketing counts go by a person's first visit. One who had only come by before without a campaign counts for the email that brought them back.
  const { data: person } = await admin.from("leads").select("person_id").eq("id", lead.id).maybeSingle();
  const { first_source, ...tags } = touchOf(ref);
  if (person?.person_id) await admin.from("funnel_people").update({ source: first_source, ...tags }).eq("person_id", person.person_id).is("utm_source", null);
}
export async function optInQuietly(admin: SupabaseClient, ref: ProspectRef | null, lead: { id: string } | null): Promise<void> {
  if (!ref || !lead) return;
  try {
    await optIn(admin, ref, lead);
  } catch (err) {
    console.error("[outreach] opt-in not recorded:", err instanceof Error ? err.message : JSON.stringify(err));
  }
}

export const prospectTokens = () => ({ link_token: newToken(), stop_token: newToken() });
export const prospectLink = (p: Pick<Prospect, "link_token">, step: number): string => `${SITE_URL}/go/${p.link_token}/${step}`;
export const prospectStopLink = (p: Pick<Prospect, "stop_token">): string => `${SITE_URL}/unsubscribe/${p.stop_token}`;
/** The mail app's own unsubscribe button: one click, no page (RFC 8058). */
export const unsubscribeHeaders = (stopToken: string): Record<string, string> => ({ "List-Unsubscribe": `<${SITE_URL}/api/public/outreach/unsubscribe?token=${stopToken}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" });
