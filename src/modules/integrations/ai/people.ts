// Pure, and safe in the browser. Stage 76: what an AI sends about a person, under plain names.
import { readExtra, REMOVED_LABELS, toProspect, type ProspectInput, type RemovedReason } from "@/modules/outreach/rules";
import type { Field } from "../operations";

export const MAX_PEOPLE = 500;
const str = (description: string, maxLength: number): Field => ({ type: "string", description, maxLength });

/** The exact names, in the order the instructions show them. */
export const PERSON_FIELDS: Record<string, Field> = {
  email: str("Their own work email. Needed when there is no phone number. Shared addresses like info@ aren't used.", 200),
  phone: str("Phone number, written any common way, for example (937) 555-0100. Needed when there is no email. A number outside the US needs its country code, for example +44 20 7946 0958.", 60),
  first_name: str("First name.", 80),
  last_name: str("Last name.", 80),
  job_title: str("Job title, for example Owner.", 160),
  business_name: str("Name of the business.", 160),
  business_type: str("What the business does, for example Roofing.", 120),
  team_size: str("How many people work there: a number or a range, for example 2 to 20.", 40),
  city: str("City.", 80),
  state: str("State.", 80),
  website: str("Website of the business.", 200),
  linkedin: str("LinkedIn page.", 300),
  facebook: str("Facebook page.", 300),
  found_at: str("The link to the page where you found them.", 500),
  why_fit: str("One sentence: why they fit what the list is for.", 500),
};
/** Words other tools use for the same thing. */
const ALSO: Record<string, string> = { email_address: "email", work_email: "email", firstname: "first_name", lastname: "last_name", full_name: "name", fullname: "name", contact_name: "name", title: "job_title", role: "job_title", position: "job_title", company: "business_name", company_name: "business_name", business: "business_name", organization: "business_name", industry: "business_type", employees: "team_size", employee_count: "team_size", company_size: "team_size", phone_number: "phone", mobile: "phone", website_url: "website", url: "website", domain: "website", linkedin_url: "linkedin", facebook_url: "facebook", facebook_page: "facebook", source_url: "found_at", source_link: "found_at", found_on: "found_at", where_found: "found_at", source: "found_at", reason: "why_fit", fit_reason: "why_fit", why_they_fit: "why_fit" };

/** One person as sent, sorted into the fields we know. Anything else is kept as other details, under the name it came with. */
export function readPerson(raw: Record<string, unknown>): ProspectInput {
  const known: Record<string, unknown> = {};
  const other: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    const plain = key.trim().toLowerCase().replace(/[\s-]+/g, "_");
    const to = Object.hasOwn(ALSO, plain) ? ALSO[plain] : plain;
    if (plain === "other_details" && value && typeof value === "object" && !Array.isArray(value)) Object.assign(other, value);
    else if ((to === "name" || Object.hasOwn(PERSON_FIELDS, to)) && (known[to] ?? "") === "" && (typeof value === "string" || typeof value === "number" || value === null)) known[to] = value;
    else other[key] = value;
  }
  const size = String(known.team_size ?? "").trim();
  return toProspect({
    email: known.email, first_name: known.first_name, last_name: known.last_name, full_name: known.name, title: known.job_title, company: known.business_name, phone: known.phone, industry: known.business_type,
    employee_count: size, team_size: size, city: known.city, state: known.state, website: known.website, linkedin: known.linkedin, facebook: known.facebook, found_at: known.found_at, why_fit: known.why_fit, extra: readExtra(other),
  });
}

/** The reason someone was refused, for the AI. It never learns whether someone is a lead, a client or a contact: only that they are here. */
export function refusal(reason: RemovedReason): string {
  if (reason === "lead" || reason === "client" || reason === "contact" || reason === "prospect") return "Already in COMPASS, and not for outreach.";
  if (reason === "stopped" || reason === "disqualified" || reason === "do_not_call") return "Marked do not contact in COMPASS.";
  if (reason === "duplicate") return "Twice in this call.";
  return `${REMOVED_LABELS[reason]}.`;
}

/** The fields of our own record behind the names an AI uses. */
export const COLUMN: Record<string, keyof ProspectInput> = { first_name: "first_name", last_name: "last_name", job_title: "title", business_name: "company", business_type: "industry", team_size: "team_size", city: "city", state: "state", phone: "phone", website: "website", linkedin: "linkedin", facebook: "facebook", found_at: "found_at", why_fit: "why_fit" };
