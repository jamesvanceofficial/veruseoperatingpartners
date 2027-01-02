// Server-only. Stage 76: what came of each list, and of each AI connection. Counted by the database; what was paid comes from Finance.
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadFinance } from "@/modules/finance/data";
import { round2, type Entry } from "@/modules/finance/rules";

export type Results = { people: number; sent: number; delivered: number; replies: number; unsubscribes: number; optIns: number; leads: number; owners: number; booked: number; clients: number; /** Stage 77: to people on the list. */ calls: number; /** Somebody was talked to. */ reached: number; walkthroughs: number; /** null: only the owner sees money. */ money: number | null };
export type ListResult = Results & { id: string; name: string; builder: string; connectionId: string | null; archived: boolean; campaigns: string[]; orgs: string[] };
export const RESULT_LABELS: [keyof Results, string][] = [["people", "People added"], ["sent", "Emails sent"], ["delivered", "Delivered"], ["replies", "Replies"], ["unsubscribes", "Unsubscribes"], ["optIns", "Opt-ins"], ["calls", "Calls made"], ["reached", "Reached by phone"], ["walkthroughs", "Walkthroughs booked by phone"], ["leads", "Leads"], ["owners", "Real owners"], ["booked", "Calls booked"], ["clients", "Clients won"], ["money", "Money received"]];

const paidBy = (entries: Pick<Entry, "kind" | "orgId" | "amount">[], orgs: Set<string>) => round2(entries.filter((e) => e.kind === "in" && e.orgId && orgs.has(e.orgId)).reduce((n, e) => n + e.amount, 0));

/** `money`: for the owner. Finance is only read when a list has led to a business. */
export async function listResults(admin: SupabaseClient, money: boolean): Promise<{ lists: ListResult[]; byConnection: Map<string, Results>; total: Results }> {
  const { data, error } = await admin.rpc("fn_list_results");
  if (error) throw error;
  const raw = data as { lists: Omit<ListResult, "money">[]; people: Record<string, number> };
  const entries = money && raw.lists.some((l) => l.orgs.length) ? (await loadFinance(admin)).entries : [];
  const lists: ListResult[] = raw.lists.map((l) => ({ ...l, money: money ? paidBy(entries, new Set(l.orgs)) : null }));
  return { lists, ...sumResults(lists, entries, raw.people, money) };
}

/** Pure. One business or person is never counted twice in a total. */
export function sumResults(lists: ListResult[], entries: Pick<Entry, "kind" | "orgId" | "amount">[], people: Record<string, number>, money: boolean): { byConnection: Map<string, Results>; total: Results } {
  const sum = (of: ListResult[], n: number): Results => {
    const add = (k: Exclude<keyof Results, "money">) => of.reduce((x, l) => x + l[k], 0);
    return { people: n, sent: add("sent"), delivered: add("delivered"), replies: add("replies"), unsubscribes: add("unsubscribes"), optIns: add("optIns"), leads: add("leads"), owners: add("owners"), booked: add("booked"), clients: add("clients"), calls: add("calls"), reached: add("reached"), walkthroughs: add("walkthroughs"), money: money ? paidBy(entries, new Set(of.flatMap((l) => l.orgs))) : null };
  };
  const ids = [...new Set(lists.flatMap((l) => (l.connectionId ? [l.connectionId] : [])))];
  return { byConnection: new Map(ids.map((id) => [id, sum(lists.filter((l) => l.connectionId === id), people[id] ?? 0)])), total: sum(lists, lists.reduce((n, l) => n + l.people, 0)) };
}
