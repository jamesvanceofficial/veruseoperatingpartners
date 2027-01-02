// Server-only. Stage 76: the post address, for a tool that can only send data. One person or a batch, onto a list named in the same message.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiCaller } from "../apiKeys";
import type { Operation } from "../operations";
import { RecordError } from "../records";
import { callOperation } from "./call";
import { addToList, findOwnList, makeList, ownList, saysAdded, type AddedAnswer, type AiOperation } from "./operations";
import { MAX_PEOPLE } from "./people";

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** { list, built_for, people: [...] }, or { list, built_for, ...one person }. `list_id` names a list that is there. */
export function readPost(body: unknown): { list?: string; listId?: string; builtFor?: string; people: Record<string, unknown>[] } | string {
  if (!isObject(body)) return "Send a JSON object with the list and the people.";
  const { list, list_id, built_for, people, ...one } = body;
  if (typeof list !== "string" && typeof list_id !== "string") return 'Say which list they belong on: "list" with its name. A new name makes a new list.';
  const who = people === undefined ? [one] : people;
  if (!Array.isArray(who) || !who.length || !who.every(isObject)) return '"people" has to be a list of records.';
  if (who.length > MAX_PEOPLE) return `At most ${MAX_PEOPLE} people in one call. You sent ${who.length}. Split them over more calls.`;
  return { list: typeof list === "string" ? list : undefined, listId: typeof list_id === "string" ? list_id : undefined, builtFor: typeof built_for === "string" ? built_for : undefined, people: who };
}

const POST: Pick<AiOperation, "name" | "title" | "fields" | "run" | "says"> = {
  name: "post_people", title: "Send people", fields: { body: { type: "string", description: "" } },
  run: async (admin, { read }, { ai }) => {
    const r = read as Exclude<ReturnType<typeof readPost>, string>;
    const list = r.listId ? await ownList(admin, ai!, r.listId, true) : ((await findOwnList(admin, ai!, r.list!)) ?? (await makeList(admin, ai!, r.list, r.builtFor)));
    return addToList(admin, ai!, list, r.people);
  },
  says: (_, r) => saysAdded(r as AddedAnswer),
};

export async function takePost(admin: SupabaseClient, caller: ApiCaller, raw: string): Promise<AddedAnswer> {
  let body: unknown = null;
  try {
    body = JSON.parse(raw);
  } catch {}
  const read = readPost(body);
  const op = { ...POST, run: async (a: SupabaseClient, _: unknown, c: ApiCaller) => { if (typeof read === "string") throw new RecordError(read, 400); return POST.run(a, { read }, c); } } as unknown as Operation;
  return (await callOperation(admin, op, caller, {}, "post")) as AddedAnswer;
}
