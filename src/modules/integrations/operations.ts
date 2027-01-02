// Server-only. Everything an API key can do, once: the REST address, the MCP
// tool and the documentation on the screen are all made from this list.
// Nothing here sends email, launches a campaign, changes Stripe or Meta, or
// deletes anything, and no private link, token or secret is ever returned.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/modules/automation/leads";
import { getAutomationSettings } from "@/modules/automation/settings";
import { buildCatalog, tally, type Counts } from "@/modules/marketingOps/attribution";
import { getReport } from "@/modules/marketingOps/data";
import { parsePeriod, rangeOf } from "@/modules/marketingOps/period";
import { PIPELINE_STAGES, type PipelineStage } from "@/modules/opportunities/labels";
import { MoveError, moveByHand } from "@/modules/opportunities/stageTransition";
import { getFigures } from "@/modules/outreach/campaigns";
import { readTags, REMOVED_LABELS, toProspect } from "@/modules/outreach/rules";
import { BUSINESS_TYPES, industryFrom, nameProblem, phoneKey, ROLES, TEAM_SIZES, tidyWebsite } from "@/modules/qualify/rules";
import { createTask, getTaskById, updateTask } from "@/modules/tasks/data";
import { isCalendarDate } from "@/shared/validate";
import { audit } from "./audit";
import type { ApiCaller, Permission } from "./apiKeys";
import { businessTypeFrom } from "./mapping";
import { addLead, addNote, addProspect, findCompany, RecordError } from "./records";

export type Field = { type: "string" | "integer" | "array"; description: string; enum?: readonly string[]; minimum?: number; maximum?: number; maxLength?: number; items?: { type: "string" } | ItemSchema; /** The longest list. 50 if left out. */ maxItems?: number; format?: string };
/** A list of records. Each one is checked by the operation, so one bad record never stops the others. */
export type ItemSchema = { type: "object"; properties: Record<string, Field>; required?: string[]; additionalProperties: boolean };
type Args = Record<string, unknown>;
export type Operation = {
  name: string;
  title: string;
  description: string;
  permission: Permission;
  method: "GET" | "POST" | "PATCH";
  /** Under /api/v1. {id} comes from the address. */
  path: string;
  fields: Record<string, Field>;
  required?: string[];
  run: (admin: SupabaseClient, args: Args, caller: ApiCaller) => Promise<unknown>;
};

const ID: Field = { type: "string", format: "uuid", description: "The record's ID." };
const LIMIT: Field = { type: "integer", minimum: 1, maximum: 100, description: "How many to return. 25 if left out." };
const OFFSET: Field = { type: "integer", minimum: 0, maximum: 100_000, description: "How many to skip, for the next page." };
const str = (description: string, maxLength = 200): Field => ({ type: "string", description, maxLength });
const oneOf = (description: string, values: readonly string[]): Field => ({ type: "string", description, enum: values });

const COLUMNS = {
  companies: "id, name, type, status, industry, website, phone, primary_address, business_role, team_size, source, notes, created_at, updated_at",
  contacts: "id, org_id, full_name, title, email, phone, is_primary, business_role, team_size, notes, created_at",
  leads: "id, org_id, contact_id, opportunity_id, origin, full_name, company_name, email, first_source, utm_source, utm_campaign, utm_content, business_role, team_size, business_type, business_type_other, website, review_reason, reviewed_at, created_at",
  pipeline: "id, org_id, name, stage, stage_changed_at, lost_reason, source, expected_value, next_action, next_action_date, pain_points, business_goals, notes, created_at",
  proposals: "id, org_id, opportunity_id, company_name, status, proposal_date, build_tier, build_price, deposit_amount, balance_amount, payment_terms, support_tier, support_price_label, valid_until, sent_at, accepted_at, declined_at, decline_reason, created_at",
  meetings: "id, org_id, opportunity_id, project_id, title, meeting_type, scheduled_at, duration_minutes, agenda, notes, decisions, follow_up_date, held_at, missed_at, cancelled_at, created_at",
  tasks: "id, org_id, project_id, title, description, status, priority, due_date, completed_at, notes, internal, created_at",
  prospects: "id, email, first_name, last_name, title, company, phone, industry, employee_count, city, state, website, linkedin, team_size, facebook, found_at, why_fit, notes, tags, lead_id, replied_at, opted_in_at, unsubscribed_at, bounced_at, complained_at, created_at",
} as const;
const TABLES = { companies: "organizations", contacts: "contacts", leads: "leads", pipeline: "opportunities", proposals: "proposals", meetings: "meetings", tasks: "tasks", prospects: "outreach_prospects" } as const;
type Kind = keyof typeof COLUMNS;

const text = (args: Args, key: string) => (typeof args[key] === "string" ? (args[key] as string).trim() : undefined);
const contains = (v: string) => `%${v.replace(/[\\%_]/g, "\\$&")}%`;

async function find(admin: SupabaseClient, kind: Kind, args: Args, by: { search?: string; eq?: Record<string, unknown>; order?: string; up?: boolean }): Promise<unknown> {
  const limit = (args.limit as number) ?? 25;
  const offset = (args.offset as number) ?? 0;
  // The columns are chosen at run time, so the client can't work out the row's type from them.
  let q = admin.from(TABLES[kind] as string).select(COLUMNS[kind] as string, { count: "exact" });
  const search = text(args, "query");
  if (search && by.search) q = q.ilike(by.search, contains(search));
  for (const [column, value] of Object.entries(by.eq ?? {})) if (value !== undefined) q = q.eq(column, value as string);
  const { data, error, count } = await q.order(by.order ?? "created_at", { ascending: by.up ?? false, nullsFirst: false }).order("id").range(offset, offset + limit - 1);
  if (error) throw error;
  return { total: count ?? 0, [kind]: data ?? [] };
}
async function one(admin: SupabaseClient, kind: Kind, id: unknown): Promise<Record<string, unknown>> {
  const { data, error } = await admin.from(TABLES[kind] as string).select(COLUMNS[kind] as string).eq("id", id as string).maybeSingle();
  if (error) throw error;
  if (!data) throw new RecordError("There is nothing with that ID.", 404);
  return data as unknown as Record<string, unknown>;
}
async function save(admin: SupabaseClient, table: string, id: string | null | undefined, change: Record<string, unknown>): Promise<void> {
  const real = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined));
  if (!id || !Object.keys(real).length) return;
  const { error } = await admin.from(table).update(real).eq("id", id);
  if (error) throw error;
}

const reader = (kind: Kind, singular: string, title: string, o: { what: string; search?: string; filters?: Record<string, Field>; eq?: (a: Args) => Record<string, unknown>; order?: string }): Operation[] => [
  { name: `search_${kind}`, title: `Search ${title}`, description: `Lists ${o.what}, newest first.`, permission: "read", method: "GET", path: `/${kind}`, fields: { ...(o.search ? { query: str("Words to look for.") } : {}), ...o.filters, limit: LIMIT, offset: OFFSET }, run: (admin, a) => find(admin, kind, a, { search: text(a, "query")?.includes("@") && ["contacts", "leads", "prospects"].includes(kind) ? "email" : o.search, eq: o.eq?.(a), order: o.order }) },
  { name: `get_${singular}`, title: `Get a ${singular}`, description: `Returns one ${singular} by its ID.`, permission: "read", method: "GET", path: `/${kind}/{id}`, fields: { id: ID }, required: ["id"], run: (admin, a) => one(admin, kind, a.id) },
];

const COMPANY: Field = { ...ID, description: "Only those of this company." };
const LEAD_FIELDS = { full_name: str("Their full name.", 120), phone: str("Phone number.", 40), website: str("Website or Facebook page."), team_size: oneOf("How many people work there.", TEAM_SIZES), business_type: str(`One of: ${BUSINESS_TYPES.join(", ")}. Anything else is kept in your own words.`, 80) };
const PROSPECT_FIELDS: Record<string, Field> = {
  first_name: str("First name.", 80), last_name: str("Last name.", 80), title: str("Job title.", 160), company: str("Company.", 160), phone: str("Phone number.", 40), industry: str("Industry.", 120),
  employee_count: { type: "integer", minimum: 0, maximum: 9_999_999, description: "Number of employees." }, city: str("City.", 80), state: str("State.", 80), website: str("Website."), linkedin: str("LinkedIn address.", 300),
  tags: { type: "array", items: { type: "string" }, description: "Tags. On an update they replace the ones it has." },
};
const TASK_STATUS = ["open", "in_progress", "blocked", "complete", "cancelled"] as const;
const PRIORITY = ["low", "medium", "high", "urgent"] as const;
const TASK_FIELDS: Record<string, Field> = { title: str("What has to be done."), description: str("More detail.", 5000), status: oneOf("Status.", TASK_STATUS), priority: oneOf("Priority.", PRIORITY), due_date: { type: "string", format: "date", description: "Due date, YYYY-MM-DD." }, notes: str("Notes.", 5000) };

const figures = (c: Counts, spend: boolean) => ({ visitors: c.visitors, leads: c.leads, qualified: c.qualified, disqualified: c.disqualified, assessments_finished: c.finished, calls_booked: c.booked, calls_held: c.held, proposals: c.proposals, clients: c.clients, new_monthly_revenue: c.monthly, ...(spend ? { ad_spend: c.spend } : {}) });

export const OPERATIONS: Operation[] = [
  ...reader("companies", "company", "companies", { what: "companies", search: "name" }),
  ...reader("contacts", "contact", "contacts", { what: "contact people", search: "full_name", filters: { company_id: COMPANY }, eq: (a) => ({ org_id: a.company_id }) }),
  ...reader("leads", "lead", "leads", { what: "leads from the website, webhooks and API keys", search: "full_name", filters: { company_id: COMPANY }, eq: (a) => ({ org_id: a.company_id }) }),
  ...reader("pipeline", "pipeline_business", "the pipeline", { what: "businesses in the pipeline with their stage", search: "name", filters: { company_id: COMPANY, stage: oneOf("Only businesses in this stage.", PIPELINE_STAGES) }, eq: (a) => ({ org_id: a.company_id, stage: a.stage }) }),
  ...reader("proposals", "proposal", "proposals", { what: "proposals", search: "company_name", filters: { company_id: COMPANY, status: oneOf("Only with this status.", ["draft", "sent", "accepted", "declined"]) }, eq: (a) => ({ org_id: a.company_id, status: a.status }) }),
  ...reader("meetings", "meeting", "meetings", { what: "meetings and booked calls, latest date first", search: "title", filters: { company_id: COMPANY }, eq: (a) => ({ org_id: a.company_id }), order: "scheduled_at" }).map((o) => ({ ...o, description: o.description.replace(", newest first", "") })),
  ...reader("tasks", "task", "tasks", { what: "tasks", search: "title", filters: { company_id: COMPANY, status: oneOf("Only with this status.", TASK_STATUS) }, eq: (a) => ({ org_id: a.company_id, status: a.status }) }),
  ...reader("prospects", "prospect", "prospects", { what: "outreach prospects", search: "company" }),
  {
    name: "get_marketing_figures", title: "Marketing figures", description: "Visitors, leads, calls and clients for a period: in total, from ads, from outreach and unattributed. Ad spend is only there once Meta is connected.",
    permission: "read", method: "GET", path: "/figures/marketing", fields: { days: oneOf("The period. 30 if left out.", ["7", "30", "90", "all"]) },
    run: async (admin, a) => {
      const zone = (await getAutomationSettings(admin)).booking_time_zone;
      const period = parsePeriod(a.days as string);
      const range = rangeOf(period, zone);
      const report = await getReport(admin, range, zone);
      const catalog = buildCatalog(report);
      const t = tally(report, catalog, range);
      return { from: range.from, to: range.to, total: figures(t.total, catalog.fromMeta), from_ads: figures(t.fromAds, catalog.fromMeta), from_outreach: figures(t.outreach, false), unattributed: figures(t.unattributed, false) };
    },
  },
  {
    name: "get_outreach_figures", title: "Outreach figures", description: "What each outreach campaign sent and what came of it.", permission: "read", method: "GET", path: "/figures/outreach", fields: {},
    run: async (admin) => ({ campaigns: (await getFigures(admin)).map((f) => ({ id: f.id, name: f.name, status: f.status, prospects: f.prospects, sent: f.sent, delivered: f.delivered, bounced: f.bounced, spam_reports: f.complained, unsubscribed: f.unsubscribed, replies: f.replies, opt_ins: f.optIns, qualified_leads: f.qualified, calls_booked: f.booked, clients: f.clients })) }),
  },
  {
    name: "create_lead", title: "Create a lead", description: "Adds a lead by the same qualifying rules as the forms on the site. Nobody is emailed about it, then or later. Someone who already is a lead gets the new details added to that lead.",
    permission: "write_records", method: "POST", path: "/leads",
    fields: { ...LEAD_FIELDS, email: str("Email address."), company: str("Company name.", 160), role: oneOf("Their role in the business. Employees and people without a business don't qualify.", ROLES), message: str("Anything they said.", 2000) },
    required: ["full_name", "email", "company", "role"],
    run: async (admin, a) => {
      const r = await addLead(admin, a as Record<string, string>, { origin: "api", source: "COMPASS API", quiet: true });
      return { id: r.id, already_a_lead: r.existing, qualified: r.qualified, needs_review: r.needsReview };
    },
  },
  {
    name: "update_lead", title: "Update a lead", description: "Changes a lead's details, on the lead and on its contact and company. The email address and the role can only be changed in COMPASS.",
    permission: "write_records", method: "PATCH", path: "/leads/{id}", fields: { id: ID, ...LEAD_FIELDS }, required: ["id"],
    run: async (admin, a) => {
      const lead = await one(admin, "leads", a.id);
      const name = text(a, "full_name");
      if (name !== undefined && nameProblem(name)) throw new RecordError("That isn't a name.");
      const kind = a.business_type === undefined ? null : businessTypeFrom(a.business_type as string);
      const website = a.website === undefined ? undefined : tidyWebsite(a.website);
      const phone = text(a, "phone");
      await save(admin, "leads", lead.id as string, { full_name: name, team_size: a.team_size, website, ...(phone === undefined ? {} : { phone_key: phoneKey(phone) }), ...(kind ? { business_type: kind.businessType, business_type_other: kind.businessTypeOther } : {}) });
      await save(admin, "contacts", lead.contact_id as string | null, { full_name: name, phone: phone === undefined ? undefined : phone || null, team_size: a.team_size });
      await save(admin, "organizations", lead.org_id as string, { website, team_size: a.team_size, ...(kind ? { industry: industryFrom(kind) } : {}) });
      return one(admin, "leads", a.id);
    },
  },
  {
    name: "create_prospect", title: "Create a prospect", description: "Adds someone to Marketing > Outreach, after the same checks as an import. They are in no campaign and get no email.",
    permission: "write_records", method: "POST", path: "/prospects", fields: { email: str("Their work email. They need this or a phone number, or both."), ...PROSPECT_FIELDS }, required: [],
    run: async (admin, a) => addProspect(admin, { ...(a as Record<string, string>), employee_count: a.employee_count === undefined ? undefined : String(a.employee_count), tags: (a.tags as string[] | undefined)?.join(",") }, { source: "api", listName: "Added with an API key" }),
  },
  {
    name: "update_prospect", title: "Update a prospect", description: "Changes a prospect's details. The email address can't be changed.", permission: "write_records", method: "PATCH", path: "/prospects/{id}", fields: { id: ID, ...PROSPECT_FIELDS, notes: str("Notes.", 5000) }, required: ["id"],
    run: async (admin, a) => {
      const now = (await one(admin, "prospects", a.id)) as { email?: string | null };
      const read = toProspect(a);
      if (read.bad_phone) throw new RecordError(`${REMOVED_LABELS[read.bad_phone.why]}. Nothing was changed.`);
      if (a.phone !== undefined && !read.phone && !now.email) throw new RecordError("They need a phone number or an email. Nothing was changed.");
      const clean = read as unknown as Record<string, unknown>;
      const change = Object.fromEntries(Object.keys(PROSPECT_FIELDS).filter((k) => a[k] !== undefined).map((k) => [k, k === "tags" ? readTags(a.tags) : clean[k]]).concat(a.notes === undefined ? [] : [["notes", text(a, "notes") || null]]));
      try {
        await save(admin, "outreach_prospects", a.id as string, change);
      } catch (err) {
        if ((err as { code?: string }).code === "23505") throw new RecordError("Somebody else in COMPASS has that phone number already. Nothing was changed.", 409);
        throw err;
      }
      return one(admin, "prospects", a.id);
    },
  },
  {
    name: "move_pipeline_stage", title: "Move a business", description: "Moves a business to another pipeline stage, as dragging its card does. A disqualified business can only be brought back in COMPASS.",
    permission: "write_records", method: "POST", path: "/pipeline/{id}/stage", fields: { id: ID, stage: oneOf("The new stage.", PIPELINE_STAGES), reason: str("Why, in a few words. Required for the stages \"lost\" and \"nurture\".") }, required: ["id", "stage"],
    run: async (admin, a) => {
      await one(admin, "pipeline", a.id);
      try {
        await moveByHand(admin, a.id as string, a.stage as PipelineStage, text(a, "reason")?.slice(0, 200) || null, null, false);
      } catch (err) {
        if (err instanceof MoveError) throw new RecordError(err.message, err.status);
        throw err;
      }
      return one(admin, "pipeline", a.id);
    },
  },
  {
    name: "create_note", title: "Add a note", description: "Adds a note to a company's history. Clients never see these.", permission: "write_notes", method: "POST", path: "/notes", fields: { company_id: { ...ID, description: "The company." }, note: str("The note.", 5000), subject: str("A short title.") }, required: ["company_id", "note"],
    run: async (admin, a) => addNote(admin, await findCompany(admin, { company_id: a.company_id as string }), a.note as string, text(a, "subject") ?? null),
  },
  {
    name: "update_note", title: "Update a note", description: "Changes the text or title of a note.", permission: "write_notes", method: "PATCH", path: "/notes/{id}", fields: { id: ID, note: str("The new text.", 5000), subject: str("The new title.") }, required: ["id"],
    run: async (admin, a) => {
      if (a.note !== undefined && !text(a, "note")) throw new RecordError("The note is empty.");
      const change = Object.fromEntries([["body", text(a, "note")], ["subject", a.subject === undefined ? undefined : text(a, "subject") || null]].filter(([, v]) => v !== undefined));
      if (!Object.keys(change).length) throw new RecordError("There is nothing to change.");
      const { data, error } = await admin.from("communication_log").update(change).eq("id", a.id as string).eq("type", "note").select("id, org_id, subject, body, occurred_at").maybeSingle();
      if (error) throw error;
      if (!data) throw new RecordError("There is no note with that ID.", 404);
      return data;
    },
  },
  {
    name: "create_task", title: "Create a task", description: "Adds a task. It is internal: a client never sees it.", permission: "write_notes", method: "POST", path: "/tasks", fields: { ...TASK_FIELDS, company_id: { ...ID, description: "The company it is about." } }, required: ["title"],
    run: async (admin, a) => {
      if (!text(a, "title")) throw new RecordError("The title is empty.");
      const orgId = a.company_id ? await findCompany(admin, { company_id: a.company_id as string }) : null;
      return { id: await createTask(admin, { title: text(a, "title")!, description: text(a, "description") || null, projectId: null, orgId, assignee: null, priority: (a.priority as string) ?? "medium", status: (a.status as string) ?? "open", dueDate: (a.due_date as string) ?? null, notes: text(a, "notes") || null, internal: true }) };
    },
  },
  {
    name: "update_task", title: "Update a task", description: "Changes a task. Finishing one that tracks a build also marks that part of the build.", permission: "write_notes", method: "PATCH", path: "/tasks/{id}", fields: { id: ID, ...TASK_FIELDS }, required: ["id"],
    run: async (admin, a) => {
      const t = await getTaskById(admin, a.id as string);
      if (!t) throw new RecordError("There is nothing with that ID.", 404);
      if (a.title !== undefined && !text(a, "title")) throw new RecordError("The title is empty.");
      const keep = (key: "description" | "notes", now: string | null) => (a[key] === undefined ? now : text(a, key) || null);
      await updateTask(admin, t.id, { title: text(a, "title") ?? t.title, description: keep("description", t.description), projectId: t.project_id, orgId: t.org_id, assignee: t.assignee, priority: (a.priority as string) ?? t.priority, status: (a.status as string) ?? t.status, dueDate: a.due_date === undefined ? t.due_date : (a.due_date as string) || null, notes: keep("notes", t.notes) });
      return one(admin, "tasks", a.id);
    },
  },
];

/** What is wrong with the arguments, or null. */
export function argumentProblem(op: Pick<Operation, "fields" | "required">, args: Args): string | null {
  const unknown = Object.keys(args).find((k) => !Object.hasOwn(op.fields, k));
  if (unknown !== undefined) return `There is no field called "${unknown.slice(0, 60)}".`;
  for (const key of op.required ?? []) if (args[key] === undefined || args[key] === "") return `"${key}" is needed.`;
  for (const [key, value] of Object.entries(args)) {
    const f = op.fields[key];
    if (f.type === "integer") {
      if (!Number.isInteger(value)) return `"${key}" has to be a whole number.`;
      if ((f.minimum !== undefined && (value as number) < f.minimum) || (f.maximum !== undefined && (value as number) > f.maximum)) return `"${key}" has to be from ${f.minimum} to ${f.maximum}.`;
    } else if (f.type === "array" && f.items?.type === "object") {
      if (!Array.isArray(value) || !value.length || value.some((v) => !v || typeof v !== "object" || Array.isArray(v))) return `"${key}" has to be a list of records.`;
      if (value.length > (f.maxItems ?? 50)) return `"${key}" can hold at most ${f.maxItems ?? 50} in one call. You sent ${value.length}. Split them over more calls.`;
    } else if (f.type === "array") {
      if (!Array.isArray(value) || value.length > 50 || value.some((v) => typeof v !== "string")) return `"${key}" has to be a list of up to 50 texts.`;
    } else {
      if (typeof value !== "string") return `"${key}" has to be text.`;
      if (f.maxLength && value.length > f.maxLength) return `"${key}" can be at most ${f.maxLength} characters.`;
      if (f.enum && !f.enum.includes(value)) return `"${key}" has to be one of: ${f.enum.join(", ")}.`;
      if (f.format === "uuid" && !isUuid(value)) return `"${key}" isn't a valid ID.`;
      if (f.format === "date" && value && !isCalendarDate(value)) return `"${key}" has to be a real date, YYYY-MM-DD.`;
    }
  }
  return null;
}

export const allowed = (op: Pick<Operation, "permission">, caller: Pick<ApiCaller, "permissions">): boolean => caller.permissions.includes(op.permission);

/** Runs one operation for one key: permission first, then the arguments, then the audit list for anything written. */
export async function runOperation(admin: SupabaseClient, op: Operation, caller: ApiCaller, args: Args): Promise<unknown> {
  if (!allowed(op, caller)) throw new RecordError("This key isn't allowed to do that.", 403);
  const problem = argumentProblem(op, args);
  if (problem) throw new RecordError(problem, 400);
  const result = await op.run(admin, args, caller);
  if (op.permission !== "read") await audit(admin, { id: null, label: `API key: ${caller.name}` }, "Used a key to write", op.title, String((result as { id?: unknown })?.id ?? args.id ?? ""));
  return result;
}

export const inputSchema = (op: Pick<Operation, "fields" | "required">) => ({ type: "object", properties: op.fields, required: op.required ?? [], additionalProperties: false });

/** The operation behind a REST address, with the ID taken out of it. */
export function matchRoute(method: string, segments: string[], operations: Operation[] = OPERATIONS): { op: Operation; id: string | null } | "wrong method" | null {
  const fits = operations.flatMap((op) => {
    const parts = op.path.slice(1).split("/");
    if (parts.length !== segments.length || !parts.every((p, i) => p === "{id}" || p === segments[i])) return [];
    return [{ op, id: parts.includes("{id}") ? segments[parts.indexOf("{id}")] : null }];
  });
  return fits.find((f) => f.op.method === method) ?? (fits.length ? "wrong method" : null);
}
