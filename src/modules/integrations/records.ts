// Server-only. The three things another system may add, shared by inbound
// webhooks, the API and MCP. Problems are RecordError, a sentence that is
// safe to send back.
import { after } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverEmail } from "@/modules/automation/email";
import { isUuid } from "@/modules/automation/leads";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { importProspects, type ImportSource } from "@/modules/outreach/importer";
import { readTags, REMOVED_LABELS, toProspect, type RemovedReason } from "@/modules/outreach/rules";
import type { Consent } from "@/modules/qualify/consent";
import { takeLead, type IntakeFrom } from "@/modules/qualify/intake";
import { companyProblem, nameProblem, tidyWebsite } from "@/modules/qualify/rules";
import { businessTypeFrom, roleFrom, teamSizeFrom } from "./mapping";

export class RecordError extends Error {
  status: number;
  constructor(message: string, status = 422) {
    super(message);
    this.status = status;
  }
}
type Fields = Record<string, string | undefined>;
const EMAIL = /^[^\s@"<>(),;:\\]+@[^\s@"<>(),;:\\]+\.[^\s@"<>(),;:\\]+$/;

/** The same checks and rules as the forms on the site. `quiet`: added with a key, so nobody is emailed. */
export async function addLead(admin: SupabaseClient, f: Fields, from: { origin: "webhook" | "api"; source: string; quiet: boolean; consent?: Consent | null; warm?: IntakeFrom["warm"] }): Promise<{ id: string; orgId: string; existing: boolean; qualified: boolean | null; needsReview: boolean }> {
  const fullName = (f.full_name ?? [f.first_name, f.last_name].filter(Boolean).join(" ")).trim().slice(0, 120);
  const companyName = (f.company ?? "").trim().slice(0, 160);
  const email = (f.email ?? "").trim().slice(0, 200);
  const role = roleFrom(f.role);
  // The forms speak to the visitor; this answer goes to another system.
  if (nameProblem(fullName)) throw new RecordError("The name is missing or isn't a name.");
  if (companyProblem(companyName)) throw new RecordError("The company name is missing or isn't a company name.");
  if (!EMAIL.test(email)) throw new RecordError("The email address isn't valid.");
  if (!role) throw new RecordError("The role has to be one of: owner, manager, employee, none.");
  const noBusiness = role === "none";
  const result = await takeLead(
    admin,
    {
      fullName, email, companyName, phone: (f.phone ?? "").slice(0, 40), revenueRange: "", employeeCount: null, biggestProblem: (f.message ?? "").slice(0, 2000), whatTheyWantBuilt: "", timeline: "",
      answers: { role, teamSize: noBusiness ? null : teamSizeFrom(f.team_size), ...(noBusiness ? { businessType: null, businessTypeOther: null } : businessTypeFrom(f.business_type)), website: noBusiness ? null : tidyWebsite(f.website) },
    },
    { origin: from.origin, siteOrigin: SITE_URL, firstSource: from.source, quiet: from.quiet, consent: from.consent, warm: from.warm }
  );
  const { emailId } = result;
  if (emailId) {
    try {
      after(() => deliverEmail(admin, emailId));
    } catch {
      // Not inside a request, which only happens in the tests.
      await deliverEmail(admin, emailId);
    }
  }
  if (!result.lead) throw new RecordError("The company was saved, but its lead record wasn't. Look it up in COMPASS before sending it again.", 500);
  return { id: result.lead.id, orgId: result.lead.org_id, existing: result.submission !== null, qualified: result.qualified, needsReview: result.review };
}

export async function addProspect(admin: SupabaseClient, f: Fields, from: { source: Extract<ImportSource, "webhook" | "api">; listName: string }): Promise<{ id: string }> {
  const p = toProspect(f);
  const summary = await importProspects(admin, [p], { source: from.source, listName: from.listName, from: { name: from.source === "webhook" ? from.listName : "An API key" }, tags: readTags(f.tags) });
  const [reason] = Object.keys(summary.removed) as RemovedReason[];
  if (reason) throw new RecordError(`Not added. ${REMOVED_LABELS[reason]}.`);
  const { data, error } = await admin.from("outreach_prospects").select("id").eq("email", p.email).single();
  if (error) throw error;
  return { id: data.id as string };
}

export async function addNote(admin: SupabaseClient, orgId: string, note: string, subject: string | null): Promise<{ id: string }> {
  if (!note.trim()) throw new RecordError("The note is empty.");
  const { data, error } = await admin.from("communication_log").insert({ org_id: orgId, type: "note", subject: subject?.trim().slice(0, 200) || null, body: note.trim().slice(0, 5000), occurred_at: new Date().toISOString() }).select("id").single();
  if (error?.code === "23503") throw new RecordError("There is no company with that ID.", 404);
  if (error) throw error;
  return { id: data.id as string };
}

/** The one company a note belongs to: by ID, then by a contact's email, then by its exact name. Never a guess between two. */
export async function findCompany(admin: SupabaseClient, f: Fields): Promise<string> {
  if (f.company_id) {
    if (!isUuid(f.company_id)) throw new RecordError("The company ID isn't valid.");
    const { data, error } = await admin.from("organizations").select("id").eq("id", f.company_id).maybeSingle();
    if (error) throw error;
    if (!data) throw new RecordError("There is no company with that ID.", 404);
    return data.id as string;
  }
  // ilike without wildcards is "the same, whatever the capitals".
  const exact = (v: string) => v.trim().replace(/[\\%_]/g, "\\$&");
  let ids: string[];
  if (f.email) {
    const { data, error } = await admin.from("contacts").select("org_id").ilike("email", exact(f.email));
    if (error) throw error;
    ids = (data ?? []).map((r) => r.org_id as string);
  } else if (f.company) {
    const { data, error } = await admin.from("organizations").select("id").ilike("name", exact(f.company));
    if (error) throw error;
    ids = (data ?? []).map((r) => r.id as string);
  } else throw new RecordError("Send the company's ID, a contact's email, or the company's name.");
  ids = [...new Set(ids)];
  if (!ids.length) throw new RecordError("No company matches.", 404);
  if (ids.length > 1) throw new RecordError("More than one company matches. Send the company ID.");
  return ids[0];
}
