// Server-only. Stage 76: everything an AI connection can do, once. The API, the MCP tools, the post address and the
// instructions are all made from this list. Nothing here sends, schedules, launches, deletes or exports anything, and
// every read and change is checked against the connection that asks: it sees its own lists and the people on them, no more.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/modules/automation/leads";
import { addPeople, listName } from "@/modules/outreach/importer";
import { renameList } from "@/modules/outreach/lists";
import { OutreachError } from "@/modules/outreach/campaigns";
import { listResults } from "@/modules/outreach/results";
import { readExtra, REMOVED_LABELS } from "@/modules/outreach/rules";
import { formatPhone } from "@/shared/phone";
import { recordEvent } from "@/modules/outreach/state";
import type { Consent } from "@/modules/qualify/consent";
import { findRepeat } from "@/modules/qualify/repeat";
import { BUSINESS_TYPES, ROLES, TEAM_SIZES } from "@/modules/qualify/rules";
import type { AiCaller, ApiCaller } from "../apiKeys";
import { roleFrom } from "../mapping";
import type { Field, Operation } from "../operations";
import { addLead, RecordError } from "../records";
import { COLUMN, MAX_PEOPLE, PERSON_FIELDS, readPerson, refusal } from "./people";

export type AiOperation = Operation & {
  permission: "lists";
  /** For the instructions. */
  example: { send: Record<string, unknown>; back: unknown };
  /** For the log, in plain words. `n`: how many people it was about. */
  says: (args: Record<string, unknown>, result: unknown) => { what: string; people?: number; message?: string; refusals?: { who: string; why: string }[] };
  /** Only while "May also add warm leads" is on. */
  warm?: boolean;
};

const str = (description: string, maxLength = 200): Field => ({ type: "string", description, maxLength });
const id = (description: string): Field => ({ type: "string", format: "uuid", description });
const LIST_ID = id("The list's ID, from create_list or my_lists.");
const PERSON_ID = id("The person's ID, from add_people or list_people.");
const LIMIT: Field = { type: "integer", minimum: 1, maximum: 500, description: "How many to return. 100 if left out." };
const OFFSET: Field = { type: "integer", minimum: 0, maximum: 10_000_000, description: "How many to skip, for the next page." };
const KNOWN_FIELDS: Record<string, Field> = { email: PERSON_FIELDS.email, phone: PERSON_FIELDS.phone, business_name: PERSON_FIELDS.business_name, website: PERSON_FIELDS.website };
const people = (description: string, properties: Record<string, Field>, more: boolean, required?: string[]): Field => ({ type: "array", description, maxItems: MAX_PEOPLE, items: { type: "object", properties, required, additionalProperties: more } });

const EX_LIST = "7b0c2f6e-0000-4000-8000-000000000001";
const EX_PERSON = "7b0c2f6e-0000-4000-8000-000000000002";
const text = (v: unknown) => (typeof v === "string" ? v.trim() : undefined);
const me = (caller: ApiCaller): AiCaller => {
  if (!caller.ai) throw new RecordError("This key isn't an AI connection.", 403);
  return caller.ai;
};

type OwnList = { id: string; name: string; built_for: string | null; archived_at: string | null };
/** A list this connection made. Someone else's list is "not there", so it can't find out about them. */
async function ownList(admin: SupabaseClient, ai: AiCaller, listId: unknown, writing = false): Promise<OwnList> {
  const { data, error } = isUuid(listId) ? await admin.from("outreach_lists").select("id, name, built_for, archived_at").eq("id", listId).eq("connection_id", ai.id).maybeSingle() : { data: null, error: null };
  if (error) throw error;
  if (!data) throw new RecordError("You have no list with that ID. my_lists shows the ones you made.", 404);
  if (writing && data.archived_at) throw new RecordError("That list was put in the archive. Make a new one.", 409);
  return data as OwnList;
}
/** Someone on one of this connection's lists. */
async function onMyLists(admin: SupabaseClient, ai: AiCaller, personId: unknown): Promise<{ id: string; email: string | null; connection_id: string | null; extra: Record<string, string> }> {
  const { data, error } = await admin.from("outreach_prospects").select("id, email, connection_id, extra, on:outreach_list_members!inner(list:outreach_lists!inner(connection_id))").eq("id", personId as string).eq("on.list.connection_id", ai.id).maybeSingle();
  if (error) throw error;
  if (!data) throw new RecordError("There is nobody with that ID on your lists.", 404);
  return data as unknown as { id: string; email: string | null; connection_id: string | null; extra: Record<string, string> };
}

const SHOWN = "id, email, first_name, last_name, title, company, industry, team_size, city, state, phone, website, linkedin, facebook, found_at, why_fit, extra, was_known, blocked, can_email, can_call, added_at, connection_id";
const shown = (ai: AiCaller, p: Record<string, unknown>) => ({
  id: p.id, email: p.email, first_name: p.first_name, last_name: p.last_name, job_title: p.title, business_name: p.company, business_type: p.industry, team_size: p.team_size, city: p.city, state: p.state, phone: p.phone, website: p.website, linkedin: p.linkedin, facebook: p.facebook,
  found_at: p.found_at, why_fit: p.why_fit, other_details: p.extra, already_known: p.was_known, do_not_contact: p.blocked, can_be_emailed: p.can_email, can_be_called: p.can_call, you_can_change_them: p.connection_id === ai.id, added_at: p.added_at,
});

export type AddedAnswer = { list_id: string; list: string; sent: number; added: number; already_known: number; refused: number; refused_people: { email: string; phone: string; name: string; why: string }[]; /** They came in, without this. */ not_used: { name: string; given: string; why: string }[]; people: { id: string; email: string | null; phone: string | null; already_known: boolean }[] };
/** People onto one of its lists, by the same checks as an import. Nobody is put in a campaign and nothing is sent. */
export async function addToList(admin: SupabaseClient, ai: AiCaller, list: Pick<OwnList, "id" | "name">, sent: Record<string, unknown>[]): Promise<AddedAnswer> {
  const r = await addPeople(admin, sent.map(readPerson), { source: "ai", listName: null, listId: list.id, from: { name: ai.name, connectionId: ai.id } });
  if (r.people.length) {
    const { error } = await admin.from("outreach_lists").update({ ai_added_at: new Date().toISOString() }).eq("id", list.id);
    if (error) throw error;
  }
  return { list_id: list.id, list: list.name, sent: r.total, added: r.kept, already_known: r.known, refused: r.examples.length, refused_people: r.examples.map((x) => ({ email: x.email, phone: x.phone ? formatPhone(x.phone) : "", name: x.name, why: refusal(x.reason) })), not_used: r.unused.map((x) => ({ name: x.name, given: x.given, why: refusal(x.why) })), people: r.people.map((p) => ({ id: p.id, email: p.email, phone: p.phone, already_known: p.known })) };
}
export const saysAdded = (r: AddedAnswer) => ({
  what: `Added people to the list "${r.list}"`, people: r.added + r.already_known,
  message: [`${r.added.toLocaleString("en-US")} new`, `${r.already_known.toLocaleString("en-US")} already known`, `${r.refused.toLocaleString("en-US")} refused`].join(", ") + ".",
  refusals: r.refused_people.map((p) => ({ who: [p.name, p.email, p.phone].filter(Boolean).join(", ") || "Nobody named", why: p.why })),
});

/** Makes a list in this connection's name. */
export async function makeList(admin: SupabaseClient, ai: AiCaller, name: unknown, builtFor: unknown): Promise<OwnList> {
  const clean = listName(text(name) ?? "");
  if (!clean) throw new RecordError("The list needs a name.", 400);
  const { data, error } = await admin.from("outreach_lists").insert({ name: clean, built_by: "ai", built_by_name: ai.name, connection_id: ai.id, built_for: text(builtFor)?.slice(0, 300) || null }).select("id, name, built_for, archived_at").single();
  if (error?.code === "23505") throw new RecordError(`There already is a list called "${clean}". Choose another name.`, 409);
  if (error) throw error;
  return data as OwnList;
}
/** Its own list with this name, if there is one. */
export async function findOwnList(admin: SupabaseClient, ai: AiCaller, name: string): Promise<OwnList | null> {
  const { data, error } = await admin.from("outreach_lists").select("id, name, built_for, archived_at").eq("connection_id", ai.id).eq("name", listName(name)).is("archived_at", null).maybeSingle();
  if (error) throw error;
  return data as OwnList | null;
}
export { ownList };

/** Proof that someone agreed to texts and emails: when, where and to which words. All three, or none of it counts. */
export function readAgreement(a: Record<string, unknown>, now = new Date()): { consent: Consent | null; why: string } {
  const [at, where, words] = [text(a.agreed_at), text(a.agreed_where), text(a.agreed_words)?.replace(/\s+/g, " ")];
  const none = (why: string) => ({ consent: null, why });
  if (!at && !where && !words) return none("No agreement to texts and emails was sent, so nobody is written to automatically.");
  if (!at || !where || !words) return none("The agreement needs agreed_at, agreed_where and agreed_words. It was not kept, so nobody is written to automatically.");
  const day = /^\d{4}-\d{2}-\d{2}/.test(at) ? new Date(at) : new Date(NaN);
  if (Number.isNaN(day.getTime()) || day > now || now.getTime() - day.getTime() > 3 * 365 * 86_400_000) return none("agreed_at has to be a real date in the last three years. The agreement was not kept, so nobody is written to automatically.");
  if (words.length < 20 || !/e-?mail/i.test(words) || !/\btexts?\b|\bsms\b|text messag/i.test(words)) return none("agreed_words has to be the exact words they agreed to, and those have to name both texts and emails. The agreement was not kept, so nobody is written to automatically.");
  return { consent: { at: day.toISOString(), page: where.slice(0, 300), text: `${words.slice(0, 1000)}` }, why: "Their agreement to texts and emails is on file." };
}

export const AI_OPERATIONS: AiOperation[] = ([
  {
    name: "create_list", title: "Make a list", description: "Makes an empty list. Say what it is for, so a person can judge who is on it. Then add people with add_people.", method: "POST", path: "/lists",
    fields: { name: str("The list's name.", 80), built_for: str("Who the list is for, for example: roofers, 2 to 20 people, Indiana and Ohio.", 300) }, required: ["name"],
    example: { send: { name: "Roofers, Indiana and Ohio", built_for: "Roofers, 2 to 20 people, Indiana and Ohio" }, back: { id: EX_LIST, name: "Roofers, Indiana and Ohio", built_for: "Roofers, 2 to 20 people, Indiana and Ohio" } },
    run: async (admin, a, c) => { const l = await makeList(admin, me(c), a.name, a.built_for); return { id: l.id, name: l.name, built_for: l.built_for }; },
    says: (a) => ({ what: `Made the list "${listName(String(a.name))}"` }),
  },
  {
    name: "update_list", title: "Rename a list", description: "Changes the name of one of your lists, or what it was built for.", method: "PATCH", path: "/lists/{id}",
    fields: { id: LIST_ID, name: str("The new name.", 80), built_for: str("What it was built for.", 300) }, required: ["id"],
    example: { send: { id: EX_LIST, name: "Roofers, Indiana" }, back: { id: EX_LIST, name: "Roofers, Indiana", built_for: "Roofers, 2 to 20 people, Indiana and Ohio" } },
    run: async (admin, a, c) => {
      await ownList(admin, me(c), a.id, true);
      if (a.name === undefined && a.built_for === undefined) throw new RecordError("There is nothing to change.", 400);
      await renameList(admin, a.id as string, { name: text(a.name), builtFor: text(a.built_for) });
      const l = await ownList(admin, me(c), a.id);
      return { id: l.id, name: l.name, built_for: l.built_for };
    },
    says: (_, r) => ({ what: `Changed the list "${(r as OwnList).name}"` }),
  },
  {
    name: "add_people", title: "Add people to a list", description: `Adds 1 to ${MAX_PEOPLE} people to one of your lists. Each one needs a phone number or an email address, or both. Everything else is optional. Someone COMPASS knows already, by email or by phone number, joins the list without a second record, and what was missing about them is filled in. People with neither, and people who may not be contacted are refused, with the reason. Nobody is emailed, called or texted by this. Any other field you send is kept under other details.`, method: "POST", path: "/lists/{id}/people",
    fields: { id: LIST_ID, people: people(`1 to ${MAX_PEOPLE} people.`, PERSON_FIELDS, true) }, required: ["id", "people"],
    example: {
      send: { id: EX_LIST, people: [{ email: "pat@roofing.example.com", first_name: "Pat", last_name: "Example", job_title: "Owner", business_name: "Example Roofing", business_type: "Roofing", team_size: "2 to 20", city: "Dayton", state: "Ohio", phone: "937-555-0100", website: "https://roofing.example.com", linkedin: "https://linkedin.com/in/example", found_at: "https://roofing.example.com/about", why_fit: "Owner-run roofing company with one crew and no office staff.", years_in_business: "12" }, { phone: "(937) 555-0102", first_name: "Sam", business_name: "Sample Roofing", why_fit: "Only a phone number on their page." }, { first_name: "Lee", business_name: "Other Roofing" }] },
      back: { list_id: EX_LIST, list: "Roofers, Indiana and Ohio", sent: 3, added: 2, already_known: 0, refused: 1, refused_people: [{ email: "", phone: "", name: "Lee", why: "No phone number or email." }], not_used: [], people: [{ id: EX_PERSON, email: "pat@roofing.example.com", phone: "+19375550100", already_known: false }, { id: EX_PERSON.replace(/2$/, "3"), email: null, phone: "+19375550102", already_known: false }] },
    },
    run: async (admin, a, c) => { const ai = me(c); return addToList(admin, ai, await ownList(admin, ai, a.id, true), a.people as Record<string, unknown>[]); },
    says: (_, r) => saysAdded(r as AddedAnswer),
  },
  {
    name: "update_person", title: "Update a person", description: "Changes a person you added. The email address can't be changed, and people COMPASS knew before you are left as they are.", method: "PATCH", path: "/people/{id}",
    fields: { id: PERSON_ID, ...Object.fromEntries(Object.entries(PERSON_FIELDS).filter(([k]) => k !== "email")), other_details: { type: "array", items: { type: "string" }, description: "More details, each as \"label: value\". They are added to the ones on file." } }, required: ["id"],
    example: { send: { id: EX_PERSON, phone: "937-555-0101", why_fit: "Hiring a second crew this month." }, back: { id: EX_PERSON, changed: ["phone", "why_fit"] } },
    run: async (admin, a, c) => {
      const ai = me(c);
      const p = await onMyLists(admin, ai, a.id);
      if (p.connection_id !== ai.id) throw new RecordError("COMPASS knew this person before you did, so you can't change them. You can add a note.", 403);
      const { other_details, ...sent } = a;
      delete sent.id;
      const clean = readPerson(sent);
      if (clean.bad_phone) throw new RecordError(`${REMOVED_LABELS[clean.bad_phone.why]}. Nothing was changed.`, 400);
      if ("phone" in sent && !clean.phone && !p.email) throw new RecordError("They need a phone number or an email. Nothing was changed.", 400);
      const changed = Object.keys(sent).filter((k) => k in COLUMN);
      const change: Record<string, unknown> = Object.fromEntries(changed.map((k) => [COLUMN[k], clean[COLUMN[k]]]));
      if ("team_size" in sent) change.employee_count = clean.employee_count;
      if (Array.isArray(other_details)) {
        const more = Object.fromEntries((other_details as string[]).map((d) => { const at = d.indexOf(":"); return at > 0 ? [d.slice(0, at), d.slice(at + 1)] : ["Detail", d]; }));
        change.extra = readExtra({ ...p.extra, ...more });
        changed.push("other_details");
      }
      if (!changed.length) throw new RecordError("There is nothing to change.", 400);
      const { error } = await admin.from("outreach_prospects").update(change).eq("id", p.id);
      if (error?.code === "23505") throw new RecordError("Somebody else in COMPASS has that phone number already. Nothing was changed.", 409);
      if (error) throw error;
      return { id: p.id, changed };
    },
    says: () => ({ what: "Changed a person's details", people: 1 }),
  },
  {
    name: "my_lists", title: "Your lists", description: "Shows the lists you made, newest first, with how many people are on each, and how many of them can be emailed, called, or both.", method: "GET", path: "/lists", fields: { limit: LIMIT, offset: OFFSET },
    example: { send: { limit: 1 }, back: { total: 3, lists: [{ id: EX_LIST, name: "Roofers, Indiana and Ohio", built_for: "Roofers, 2 to 20 people, Indiana and Ohio", status: "new", people: 212, new: 198, already_known: 14, with_email: 170, with_phone: 160, can_be_emailed: 168, can_be_called: 159, both: 117, do_not_contact: 2 }] } },
    run: async (admin, a, c) => {
      const ai = me(c);
      const [from, n] = [(a.offset as number) ?? 0, (a.limit as number) ?? 100];
      const { data, error, count: total } = await admin.from("v_outreach_lists").select("id, name, built_for, status, people, known, new, with_email, with_phone, can_email, can_call, both_ways, blocked, created_at", { count: "exact" }).eq("connection_id", ai.id).order("created_at", { ascending: false }).order("id").range(from, from + n - 1);
      if (error && error.code !== "PGRST103") throw error;
      return { total: total ?? 0, lists: (data ?? []).map((l) => ({ id: l.id, name: l.name, built_for: l.built_for, status: l.status, people: l.people, new: l.new, already_known: l.known, with_email: l.with_email, with_phone: l.with_phone, can_be_emailed: l.can_email, can_be_called: l.can_call, both: l.both_ways, do_not_contact: l.blocked })) };
    },
    says: () => ({ what: "Looked at its lists" }),
  },
  {
    name: "list_people", title: "The people on a list", description: "Shows the people on one of your lists, a page at a time, with the true total.", method: "GET", path: "/lists/{id}/people", fields: { id: LIST_ID, limit: LIMIT, offset: OFFSET }, required: ["id"],
    example: { send: { id: EX_LIST, limit: 1 }, back: { total: 212, people: [{ id: EX_PERSON, email: "pat@roofing.example.com", first_name: "Pat", last_name: "Example", job_title: "Owner", business_name: "Example Roofing", already_known: false, do_not_contact: false, you_can_change_them: true }] } },
    run: async (admin, a, c) => {
      const ai = me(c);
      const l = await ownList(admin, ai, a.id);
      const [from, n] = [(a.offset as number) ?? 0, (a.limit as number) ?? 100];
      const { data, error, count: total } = await admin.from("v_list_people").select(SHOWN, { count: "exact" }).eq("list_id", l.id).order("added_at").order("id").range(from, from + n - 1);
      if (error && error.code !== "PGRST103") throw error;
      return { list: l.name, total: total ?? 0, people: (data ?? []).map((p) => shown(ai, p)) };
    },
    says: (_, r) => ({ what: `Looked at the people on "${(r as { list: string }).list}"`, people: (r as { people: unknown[] }).people.length }),
  },
  {
    name: "check_known", title: "Check who is known", description: `Says for up to ${MAX_PEOPLE} people or businesses whether COMPASS has them already, so you don't spend effort on them. Send an email, a phone number, a business name or a website for each. The answers come in the same order.`, method: "POST", path: "/check",
    fields: { people: people(`1 to ${MAX_PEOPLE} people or businesses.`, KNOWN_FIELDS, false) }, required: ["people"],
    example: { send: { people: [{ email: "pat@roofing.example.com" }, { business_name: "Example Roofing LLC", website: "roofing.example.com" }] }, back: { results: [{ person_known: true, business_known: false, do_not_contact: false }, { person_known: false, business_known: true, do_not_contact: false }] } },
    run: async (admin, a) => {
      const asked = (a.people as Record<string, unknown>[]).map((p) => Object.fromEntries(Object.keys(KNOWN_FIELDS).flatMap((k) => (typeof p[k] === "string" ? [[k, (p[k] as string).slice(0, 300)]] : []))));
      if (asked.some((p) => !Object.keys(p).length)) throw new RecordError("Each one needs an email, a phone number, a business name or a website.", 400);
      const { data, error } = await admin.rpc("fn_ai_known", { p_asked: asked });
      if (error) throw error;
      return { results: data };
    },
    says: (a, r) => ({ what: "Checked who is in COMPASS already", people: (a.people as unknown[]).length, message: `${(r as { results: { person_known: boolean; business_known: boolean }[] }).results.filter((x) => x.person_known || x.business_known).length.toLocaleString("en-US")} known.` }),
  },
  {
    name: "add_note", title: "Add a note to a person", description: "Adds a note to someone on one of your lists. Only VERUS reads it.", method: "POST", path: "/people/{id}/notes", fields: { id: PERSON_ID, note: str("The note.", 2000) }, required: ["id", "note"],
    example: { send: { id: EX_PERSON, note: "Posted on Facebook that he can't keep up with calls." }, back: { id: EX_PERSON, saved: true } },
    run: async (admin, a, c) => {
      const ai = me(c);
      const p = await onMyLists(admin, ai, a.id);
      const note = text(a.note);
      if (!note) throw new RecordError("The note is empty.", 400);
      await recordEvent(admin, p.id, null, "note", `${ai.name}: ${note}`);
      return { id: p.id, saved: true };
    },
    says: () => ({ what: "Added a note to a person", people: 1 }),
  },
  {
    name: "my_results", title: "Results of your lists", description: "What came of each list you made, and of all of them together: emails sent and delivered, replies, unsubscribes, opt-ins, calls made, people reached by phone, walkthroughs booked by phone, leads, real owners, calls booked and clients. Use it to learn which lists work.", method: "GET", path: "/results", fields: {},
    example: { send: {}, back: { all_lists: { people: 212, emails_sent: 120, delivered: 118, replies: 9, unsubscribes: 2, opt_ins: 6, calls_made: 40, reached_by_phone: 14, walkthroughs_booked_by_phone: 2, leads: 6, real_owners: 5, calls_booked: 3, clients: 1 }, lists: [{ id: EX_LIST, name: "Roofers, Indiana and Ohio", campaigns: ["Leads dried up"], people: 212, emails_sent: 120 }] } },
    run: async (admin, _a, c) => {
      const ai = me(c);
      const r = await listResults(admin, false);
      const plain = (x: Omit<(typeof r)["total"], "money">) => ({ people: x.people, emails_sent: x.sent, delivered: x.delivered, replies: x.replies, unsubscribes: x.unsubscribes, opt_ins: x.optIns, calls_made: x.calls, reached_by_phone: x.reached, walkthroughs_booked_by_phone: x.walkthroughs, leads: x.leads, real_owners: x.owners, calls_booked: x.booked, clients: x.clients });
      const all = r.byConnection.get(ai.id);
      return { all_lists: all ? plain(all) : null, lists: r.lists.filter((l) => l.connectionId === ai.id).map((l) => ({ id: l.id, name: l.name, campaigns: l.campaigns, ...plain(l) })) };
    },
    says: () => ({ what: "Looked at its results" }),
  },
  {
    name: "add_warm_lead", title: "Add a warm lead", warm: true, description: "Adds someone who wants to hear from VERUS as a lead, by the same rules as the forms on the site. Nobody writes to them automatically unless you send proof that they agreed to texts and emails: when, where, and the exact words.", method: "POST", path: "/warm-leads",
    fields: {
      list_id: id("The list they came from."), full_name: str("Their full name.", 120), email: PERSON_FIELDS.email, phone: PERSON_FIELDS.phone, business_name: str("Name of the business.", 160),
      role: { type: "string", enum: ROLES, description: "Their role in the business. Employees and people without a business don't qualify." }, team_size: { type: "string", enum: TEAM_SIZES, description: "How many people work there." }, business_type: str(`One of: ${BUSINESS_TYPES.join(", ")}. Anything else is kept in your own words.`, 80), website: PERSON_FIELDS.website, message: str("What they said they need.", 2000),
      agreed_at: str("When they agreed to texts and emails, for example 2027-01-02T15:04:00Z.", 40), agreed_where: str("The page or place where they agreed.", 300), agreed_words: str("The exact words they agreed to.", 1000),
    }, required: ["list_id", "full_name", "email", "business_name", "role"],
    example: { send: { list_id: EX_LIST, full_name: "Pat Example", email: "pat@roofing.example.com", business_name: "Example Roofing", role: "owner", message: "Wants someone to answer the phone." }, back: { added: true, qualified: true, needs_review: false, agreement: "No agreement to texts and emails was sent, so nobody is written to automatically." } },
    run: async (admin, a, c) => {
      const ai = me(c);
      if (!ai.warmLeads) throw new RecordError("Adding warm leads is switched off for this connection.", 403);
      const list = await ownList(admin, ai, a.list_id, true);
      const [email, phone] = [text(a.email) ?? "", text(a.phone) ?? ""];
      const { data: known, error } = await admin.rpc("fn_ai_known", { p_asked: [{ email, phone }] });
      if (error) throw error;
      if ((known as { do_not_contact: boolean }[] | null)?.[0]?.do_not_contact) throw new RecordError("They are marked do not contact in COMPASS.", 409);
      // Someone who is a lead already is left exactly as they are.
      if ((await findRepeat(admin, { email, phone, role: roleFrom(text(a.role)) })).decision === "attach") throw new RecordError("They are in COMPASS already. Nothing was changed.", 409);
      const { consent, why } = readAgreement(a);
      const r = await addLead(admin, { full_name: text(a.full_name), email, phone, company: text(a.business_name), role: text(a.role), team_size: text(a.team_size), business_type: text(a.business_type), website: text(a.website), message: text(a.message) }, { origin: "api", source: ai.name, quiet: !consent, consent, warm: { listId: list.id, listName: list.name } });
      return { added: true, qualified: r.qualified, needs_review: r.needsReview, agreement: why };
    },
    says: (a, r) => ({ what: "Added a warm lead", people: 1, message: `${String(a.business_name)}. ${(r as { agreement: string }).agreement}` }),
  },
] as Omit<AiOperation, "permission">[]).map((o) => ({ ...o, permission: "lists" as const }));

/** A list that changed in the meantime, or a name that is taken, is told to the AI as it is. */
export const asRecordError = (err: unknown): unknown => (err instanceof OutreachError ? new RecordError(err.message, 409) : err);
