// Server-only. Apollo: finds people (free) and gets their work email (one
// Apollo credit each, so only ever for people the owner chose to pull).
// Phone numbers and personal addresses are never asked for.
import type { RawProspect } from "@/modules/outreach/csv";
import { callOut, type Sender } from "./outbound";

const BASE = "https://api.apollo.io/api/v1";
/** Safe to show as is: never contains the key. `planBlocked`: the account's plan doesn't include this. */
export class ApolloError extends Error {
  planBlocked: boolean;
  constructor(message: string, planBlocked = false) {
    super(message);
    this.planBlocked = planBlocked;
  }
}

async function post<T>(key: string, path: string, body: unknown, send: Sender): Promise<T> {
  let res;
  try {
    res = await send(`${BASE}/${path}`, { method: "POST", headers: { "x-api-key": key, "Content-Type": "application/json", Accept: "application/json", "Cache-Control": "no-cache" }, body: JSON.stringify(body ?? {}), timeoutMs: 30_000 });
  } catch {
    throw new ApolloError("Apollo couldn't be reached. Try again in a moment.");
  }
  if (res.status === 401) throw new ApolloError("Apollo doesn't accept this key. Check it, or make a new one in Apollo.");
  if (res.status === 403) throw new ApolloError("Your Apollo plan, or this key, doesn't allow this. Use a CSV export instead.", true);
  if (res.status === 429) throw new ApolloError("Apollo is limiting requests for now. Try again in a few minutes.");
  if (res.status === 422) throw new ApolloError("Apollo couldn't use those filters. Change them and try again.");
  if (res.status < 200 || res.status > 299) throw new ApolloError(`Apollo answered with an error (${res.status}).`);
  try {
    return JSON.parse(res.body) as T;
  } catch {
    throw new ApolloError("Apollo sent an answer COMPASS couldn't read.");
  }
}

export type ApolloFilters = { titles: string[]; industries: string[]; states: string[]; employeesFrom: number | null; employeesTo: number | null };

const words = (v: unknown) => [...new Set(String(v ?? "").split(",").map((s) => s.trim().slice(0, 80)).filter(Boolean))].slice(0, 20);
export function readFilters(body: Record<string, unknown> | null): ApolloFilters | string {
  const whole = (v: unknown) => (v === undefined || v === null || v === "" ? null : Number(v));
  const [from, to] = [whole(body?.employees_from), whole(body?.employees_to)];
  for (const n of [from, to]) if (n !== null && (!Number.isInteger(n) || n < 1 || n > 1_000_000)) return "The number of employees has to be a whole number.";
  if (from !== null && to !== null && to < from) return "The employee range is the wrong way round.";
  const f = { titles: words(body?.titles), industries: words(body?.industries), states: words(body?.states), employeesFrom: from, employeesTo: to };
  return f.titles.length || f.industries.length || f.states.length || from !== null || to !== null ? f : "Choose at least one filter.";
}

const query = (f: ApolloFilters, page: number, perPage: number) => {
  const q = new URLSearchParams();
  f.titles.forEach((t) => q.append("person_titles[]", t));
  f.industries.forEach((t) => q.append("organization_industries[]", t));
  // "Indiana" alone could be elsewhere too: the owner's prospects are in the US.
  f.states.forEach((s) => q.append("person_locations[]", /,|\bus\b/i.test(s) ? s : `${s}, US`));
  if (f.employeesFrom !== null || f.employeesTo !== null) q.append("organization_num_employees_ranges[]", `${f.employeesFrom ?? 1},${f.employeesTo ?? 1_000_000}`);
  q.set("page", String(page));
  q.set("per_page", String(perPage));
  return `mixed_people/api_search?${q}`;
};

type Search = { total_entries?: number; people?: { id: string }[] };
export const countPeople = async (key: string, f: ApolloFilters, send: Sender = callOut): Promise<number> => Number((await post<Search>(key, query(f, 1, 1), null, send)).total_entries ?? 0);

type Match = { id: string; first_name?: string; last_name?: string; title?: string; email?: string | null; city?: string; state?: string; linkedin_url?: string; organization?: { name?: string; website_url?: string; industry?: string; estimated_num_employees?: number; phone?: string } | null } | null;
export type Pulled = RawProspect & { apollo_id: string };

/** The next people who fit and weren't pulled before, with their work email where Apollo has one. */
export async function pullPeople(key: string, f: ApolloFilters, want: number, had: (ids: string[]) => Promise<Set<string>>, send: Sender = callOut): Promise<Pulled[]> {
  const ids: string[] = [];
  for (let page = 1; page <= 20 && ids.length < want; page++) {
    const people = (await post<Search>(key, query(f, page, 100), null, send)).people ?? [];
    if (!people.length) break;
    const already = await had(people.map((p) => p.id));
    ids.push(...people.map((p) => p.id).filter((id) => !already.has(id) && !ids.includes(id)));
    if (people.length < 100) break;
  }
  const out: Pulled[] = [];
  for (let i = 0; i < Math.min(ids.length, want); i += 10) {
    const details = ids.slice(i, Math.min(i + 10, want)).map((id) => ({ id }));
    const { matches } = await post<{ matches?: Match[] }>(key, "people/bulk_match?reveal_personal_emails=false&reveal_phone_number=false", { details }, send).catch((err: unknown) => {
      // What was already paid for is kept.
      if (out.length) return { matches: [] };
      throw err;
    });
    for (const m of matches ?? [])
      if (m) out.push({ apollo_id: m.id, first_name: m.first_name, last_name: m.last_name, title: m.title, email: m.email ?? "", city: m.city, state: m.state, linkedin: m.linkedin_url, company: m.organization?.name, website: m.organization?.website_url, industry: m.organization?.industry, phone: m.organization?.phone, employee_count: m.organization?.estimated_num_employees === undefined ? undefined : String(m.organization.estimated_num_employees) });
  }
  return out;
}

/** One harmless call that spends nothing: how much of the account's allowance is used. */
export async function testApollo(key: string, send: Sender = callOut): Promise<string> {
  try {
    await post(key, "usage_stats/api_usage_stats", {}, send);
    return "Connected to Apollo.";
  } catch (err) {
    // Only a "master" key may read usage. The free people search says as much about whether the key works.
    if (!(err instanceof ApolloError) || !err.planBlocked) throw err;
    await post(key, "mixed_people/api_search?page=1&per_page=1", null, send);
    return "Connected to Apollo. People search is allowed.";
  }
}
