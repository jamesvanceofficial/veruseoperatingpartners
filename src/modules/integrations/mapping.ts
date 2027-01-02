// Pure, and safe in the browser. How the fields another system sends become ours.
import { BUSINESS_TYPE_LABELS, BUSINESS_TYPES, ROLE_LABELS, ROLES, TEAM_SIZE_LABELS, TEAM_SIZES, type BusinessRole, type BusinessType, type TeamSize } from "@/modules/qualify/rules";

export const PURPOSES = {
  create_lead: "Create a lead",
  create_prospect: "Create a prospect",
  add_note: "Add a note to a company",
} as const;
export type Purpose = keyof typeof PURPOSES;
export const isPurpose = (v: unknown): v is Purpose => typeof v === "string" && v in PURPOSES;

export type TargetField = { key: string; label: string; required?: boolean; hint?: string; /** Names another system may use for it. */ also: string[] };
const PERSON: TargetField[] = [
  { key: "email", label: "Email", required: true, also: ["email", "emailaddress", "workemail"] },
  { key: "full_name", label: "Full name", hint: "Or use first and last name", also: ["fullname", "name", "contactname"] },
  { key: "first_name", label: "First name", also: ["firstname", "first"] },
  { key: "last_name", label: "Last name", also: ["lastname", "last", "surname"] },
  { key: "phone", label: "Phone", also: ["phone", "phonenumber", "mobile", "tel"] },
  { key: "company", label: "Company", also: ["company", "companyname", "business", "businessname", "organization"] },
  { key: "website", label: "Website", also: ["website", "url", "companywebsite"] },
];
export const TARGET_FIELDS: Record<Purpose, TargetField[]> = {
  create_lead: [
    ...PERSON.map((f) => (f.key === "company" ? { ...f, required: true } : f)),
    { key: "role", label: "Role", required: true, hint: `${Object.values(ROLE_LABELS).join(", ")}`, also: ["role", "businessrole", "yourrole"] },
    { key: "team_size", label: "Team size", also: ["teamsize", "employees", "employeecount", "companysize"] },
    { key: "business_type", label: "Business type", also: ["businesstype", "industry"] },
    { key: "message", label: "Message", also: ["message", "notes", "comments", "question", "details"] },
  ],
  create_prospect: [
    ...PERSON.map((f) => (f.key === "email" ? { ...f, required: false, hint: "They need an email or a phone number, or both" } : f)),
    { key: "title", label: "Job title", also: ["title", "jobtitle", "position"] },
    { key: "industry", label: "Industry", also: ["industry"] },
    { key: "employee_count", label: "Employee count", also: ["employees", "employeecount", "headcount"] },
    { key: "city", label: "City", also: ["city"] },
    { key: "state", label: "State", also: ["state", "region"] },
    { key: "linkedin", label: "LinkedIn", also: ["linkedin", "linkedinurl"] },
    { key: "tags", label: "Tags", also: ["tags", "labels"] },
  ],
  add_note: [
    { key: "company_id", label: "Company ID", hint: "Or the email, or the company's exact name", also: ["companyid", "organizationid"] },
    { key: "email", label: "Contact's email", also: ["email", "emailaddress"] },
    { key: "company", label: "Company name", also: ["company", "companyname", "business"] },
    { key: "note", label: "Note", required: true, also: ["note", "message", "text", "body", "comment"] },
    { key: "subject", label: "Note title", also: ["subject", "title"] },
  ],
};

/** Our field -> where to find it: "contact.email", or "=Owner or partner" for a value that never changes. */
export type FieldMapping = Record<string, string>;
export function cleanFieldMapping(value: unknown, purpose: Purpose): FieldMapping {
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return Object.fromEntries(TARGET_FIELDS[purpose].flatMap(({ key }) => (typeof v[key] === "string" && (v[key] as string).trim() ? [[key, (v[key] as string).trim().slice(0, 200)]] : [])));
}

/** The value at "a.b.0.c", as text. Only what the sender put there: nothing inherited, no objects. */
export function valueAt(payload: unknown, path: string): string | null {
  if (path.startsWith("=")) return path.slice(1).trim() || null;
  let at: unknown = payload;
  for (const part of path.split(".")) {
    if (at === null || typeof at !== "object" || !Object.hasOwn(at, part)) return null;
    at = (at as Record<string, unknown>)[part];
  }
  if (Array.isArray(at)) at = at.filter((v) => typeof v === "string" || typeof v === "number").join(", ");
  return typeof at === "string" || typeof at === "number" || typeof at === "boolean" ? String(at).trim().slice(0, 5000) || null : null;
}

/** Every place in a payload that holds a value: the choices on the mapping screen. */
export function pathsIn(payload: unknown, prefix = "", depth = 0): string[] {
  if (payload === null || typeof payload !== "object" || depth > 5) return [];
  return Object.entries(payload as Record<string, unknown>).flatMap(([k, v]) => (k.includes(".") ? [] : v !== null && typeof v === "object" ? pathsIn(v, `${prefix}${k}.`, depth + 1) : [`${prefix}${k}`])).slice(0, 200);
}

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** A first guess, by name, for every field that isn't mapped yet. */
export function suggestMapping(payload: unknown, purpose: Purpose): FieldMapping {
  const paths = pathsIn(payload);
  const out: FieldMapping = {};
  for (const f of TARGET_FIELDS[purpose]) {
    const hit = f.also.flatMap((name) => paths.filter((p) => plain(p.split(".").at(-1)!) === name))[0];
    if (hit) out[f.key] = hit;
  }
  return out;
}

export function readFields(payload: unknown, mapping: FieldMapping, purpose: Purpose): { ok: true; value: Record<string, string> } | { ok: false; error: string } {
  const value: Record<string, string> = {};
  for (const f of TARGET_FIELDS[purpose]) {
    const found = mapping[f.key] ? valueAt(payload, mapping[f.key]) : null;
    if (found) value[f.key] = found;
    else if (f.required) return { ok: false, error: mapping[f.key] ? `${f.label} is missing: there is nothing at "${mapping[f.key]}".` : `${f.label} isn't mapped yet.` };
  }
  return { ok: true, value };
}

// ---------- the form's questions, in another system's words ----------

const find = <T extends string>(value: string | undefined, keys: readonly T[], labels: Record<T, string>): T | null => (value ? (keys.find((k) => k === value.toLowerCase().trim() || plain(labels[k]) === plain(value)) ?? null) : null);
/** The key or our own wording. Never a guess: "CEO" is not read as owner, it has to be mapped. */
export const roleFrom = (v: string | undefined): BusinessRole | null => find(v, ROLES, ROLE_LABELS);
export function teamSizeFrom(v: string | undefined): TeamSize | null {
  const known = find(v, TEAM_SIZES, TEAM_SIZE_LABELS);
  if (known || !v || !/^\d{1,7}$/.test(v)) return known;
  const n = Number(v);
  return n < 1 ? null : n === 1 ? "1" : n <= 5 ? "2-5" : n <= 20 ? "6-20" : n <= 50 ? "21-50" : "51+";
}
export function businessTypeFrom(v: string | undefined): { businessType: BusinessType | null; businessTypeOther: string | null } {
  const known = find(v, BUSINESS_TYPES, BUSINESS_TYPE_LABELS);
  if (known && known !== "other") return { businessType: known, businessTypeOther: null };
  const own = (v ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
  return !known && /\p{L}.*\p{L}/u.test(own) ? { businessType: "other", businessTypeOther: own } : { businessType: null, businessTypeOther: null };
}
