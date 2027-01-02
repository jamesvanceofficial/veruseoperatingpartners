// Server-only. Someone who typed a phone or an email on the last step of the lead form and left (Stage 74).
// They get an ordinary business record without a row in leads, and everything automatic runs on that table:
// nothing is ever sent to them by itself. Finishing the form adds the lead to the same record.
import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeEmail } from "@/modules/automation/email";
import { firstTouch, isUuid } from "@/modules/automation/leads";
import { isTimeZone } from "@/modules/automation/time";
import { addBusiness, updateStarted, type ContactInquiryInput } from "@/modules/marketing/data";
import { findRepeat } from "@/modules/qualify/repeat";
import { phoneKey, type Answers } from "@/modules/qualify/rules";
import { publicPath } from "@/modules/tracking/paths";

/** `form`: what they had typed when the record was last saved. null: it came from another browser, so it only fills gaps. */
export type Before = { orgId: string; contactId: string; opportunityId: string; form: ContactInquiryInput | null };
type Start = { id: string; token: string; org_id: string | null; finished_at: string | null; full_name: string | null; company_name: string | null; email: string | null; phone: string | null; hurts: string | null; business_role: Answers["role"]; team_size: Answers["teamSize"]; business_type: Answers["businessType"]; business_type_other: string | null; website: string | null };

const busy = new Map<string, Promise<unknown>>();
/** The saves of one form, one after the other: what they typed last and the finished form can't overtake each other. */
export async function oneAtATime<T>(token: string | null, work: () => Promise<T>): Promise<T> {
  if (!token) return work();
  const turn = (busy.get(token) ?? Promise.resolve()).then(work, work);
  const quiet = turn.catch(() => {});
  busy.set(token, quiet);
  try {
    return await turn;
  } finally {
    if (busy.get(token) === quiet) busy.delete(token);
  }
}

const inquiry = (s: Omit<Start, "id" | "token" | "org_id" | "finished_at">): ContactInquiryInput => ({
  fullName: s.full_name ?? "", companyName: s.company_name ?? "", email: s.email ?? "", phone: s.phone ?? "", biggestProblem: s.hurts ?? "", revenueRange: "", employeeCount: null, whatTheyWantBuilt: "", timeline: "", unfinished: true,
  answers: { role: s.business_role, teamSize: s.team_size, businessType: s.business_type, businessTypeOther: s.business_type_other, website: s.website },
});

async function read(admin: SupabaseClient, token: string): Promise<Start | null> {
  const { data, error } = await admin.from("form_starts").select("*").eq("token", token).maybeSingle();
  if (error) throw error;
  return data as Start | null;
}

/** The records of a business that is still only a started form: no lead, and not closed by staff. */
async function stillStarted(admin: SupabaseClient, orgId: string): Promise<Omit<Before, "form"> | null> {
  const [lead, contact, record] = await Promise.all([
    admin.from("leads").select("id").eq("org_id", orgId).limit(1).maybeSingle(),
    admin.from("contacts").select("id").eq("org_id", orgId).order("is_primary", { ascending: false }).limit(1).maybeSingle(),
    admin.from("opportunities").select("id, stage").eq("org_id", orgId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  for (const r of [lead, contact, record]) if (r.error) throw r.error;
  return lead.data || !contact.data || !record.data || record.data.stage === "lost" ? null : { orgId, contactId: contact.data.id as string, opportunityId: record.data.id as string };
}

/** The record this form was started on: by its own token, else by the same email, else by the same phone. */
export async function findStarted(admin: SupabaseClient, by: { token?: string | null; email: string; phone: string }): Promise<Before | null> {
  const own = by.token ? await read(admin, by.token) : null;
  if (own?.org_id && !own.finished_at) {
    const at = await stillStarted(admin, own.org_id);
    if (at) return { ...at, form: inquiry(own) };
  }
  for (const [column, value] of [["email", by.email ? normalizeEmail(by.email) : null], ["phone_key", phoneKey(by.phone)]] as const) {
    if (!value) continue;
    const { data, error } = await admin.from("form_starts").select("org_id").eq(column, value).is("finished_at", null).order("created_at", { ascending: false });
    if (error) throw error;
    for (const orgId of new Set((data ?? []).map((r) => r.org_id as string | null))) {
      const at = orgId ? await stillStarted(admin, orgId) : null;
      if (at) return { ...at, form: null };
    }
  }
  return null;
}

const TOUCHED = ["calls", "communication_log", "meetings", "tasks", "call_sheets", "assistant_conversations", "proposals", "assessments"] as const;
/** Takes back a record we made a moment ago, when it turns out to be someone we already have. Anything done on it since keeps it. */
async function dropUnused(admin: SupabaseClient, orgId: string): Promise<boolean> {
  if (!(await stillStarted(admin, orgId))) return false;
  const counts = await Promise.all(TOUCHED.map((t) => admin.from(t).select("org_id", { count: "exact", head: true }).eq("org_id", orgId)));
  for (const c of counts) if (c.error) throw c.error;
  if (counts.some((c) => c.count)) return false;
  const { error: moveError } = await admin.from("form_starts").update({ org_id: null }).eq("org_id", orgId);
  if (moveError) throw moveError;
  const { error } = await admin.from("organizations").delete().eq("id", orgId);
  if (error) throw error;
  return true;
}

export type StartForm = { token: string; fullName: string; companyName: string; email: string; phone: string; hurts: string; answers: Answers; visitId: unknown; page: unknown; timeZone: unknown };

/** Saves how far they got. Called again and again while they type: always the same record. */
export async function saveStart(admin: SupabaseClient, f: StartForm): Promise<void> {
  const before = await read(admin, f.token);
  if (before?.finished_at) return;
  const a = f.answers;
  const key = phoneKey(f.phone);
  const typed = {
    full_name: f.fullName, company_name: f.companyName, email: f.email ? normalizeEmail(f.email) : null, phone: key ? f.phone : null, hurts: f.hurts || null,
    business_role: a.role, team_size: a.teamSize, business_type: a.businessType, business_type_other: a.businessTypeOther, website: a.website,
  };
  const row = { ...typed, phone_key: key, updated_at: new Date().toISOString() };
  let orgId = before?.org_id ?? null;
  if (before) {
    const { error } = await admin.from("form_starts").update(row).eq("id", before.id);
    if (error) throw error;
  } else {
    const visitId = isUuid(f.visitId) ? f.visitId : null;
    const { first_source, utm_source, utm_campaign, utm_content, utm_term } = await firstTouch(admin, visitId);
    const { error } = await admin.from("form_starts").insert({ ...row, token: f.token, visit_id: visitId, page: typeof f.page === "string" ? publicPath(f.page) : null, time_zone: isTimeZone(f.timeZone) ? f.timeZone : null, first_source, utm_source, utm_campaign, utm_content, utm_term });
    if (error) throw error;
  }

  // Someone we already have: it is noted on their page, and nothing on file changes.
  const known = await findRepeat(admin, { email: f.email, phone: f.phone, role: a.role });
  if (known.decision === "attach") {
    if (orgId === known.lead.org_id || (orgId && (await stillStarted(admin, orgId)) && !(await dropUnused(admin, orgId)))) return;
    orgId = known.lead.org_id;
  } else {
    const started = await findStarted(admin, { token: f.token, email: f.email, phone: f.phone });
    if (started) await updateStarted(admin, { ...started, form: started.form && before ? inquiry(before) : null }, inquiry(typed));
    orgId = started?.orgId ?? (await addBusiness(admin, inquiry(typed))).organizationId;
    if (orgId === before?.org_id) return;
  }
  const { error } = await admin.from("form_starts").update({ org_id: orgId }).eq("token", f.token);
  if (error) throw error;
}

/** The form was sent. Nothing typed earlier can start a record again. Never fails the form. */
export async function finishStart(admin: SupabaseClient, token: string | null | undefined, lead: { id: string; org_id: string } | null): Promise<void> {
  if (!token || !lead) return;
  try {
    const row = await read(admin, token);
    if (row?.finished_at) return;
    if (row?.org_id && row.org_id !== lead.org_id) await dropUnused(admin, row.org_id);
    const done = { org_id: lead.org_id, lead_id: lead.id, finished_at: new Date().toISOString() };
    const { error } = row ? await admin.from("form_starts").update(done).eq("id", row.id) : await admin.from("form_starts").insert({ token, ...done });
    if (error) throw error;
  } catch (err) {
    console.error("[form] started form not closed:", err instanceof Error ? err.message : JSON.stringify(err));
  }
}
