// Server-only. Stage 76: one operation for one caller, whichever way it came in. For an AI connection every call is written down.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiCaller, ApiCaller } from "../apiKeys";
import { allowed, argumentProblem, OPERATIONS, runOperation, type Operation } from "../operations";
import { RecordError } from "../records";
import { logCall, type AiWay } from "./connections";
import { AI_OPERATIONS, asRecordError, type AiOperation } from "./operations";

/** 500 people with long notes fit; much more than that is a mistake. */
export const AI_MAX_BYTES = 3 * 1024 * 1024;
export const AI_LIMITS_TEXT = "It can't send or schedule emails or texts, start or change a campaign, delete or export anything, see leads, clients, money or settings, or see other connections.";
export const AI_INSTRUCTIONS = `COMPASS is the CRM of VERUS Operating Partners. You build lists of prospects here. Make a list with create_list, check who is known with check_known, then add people with add_people, up to 500 in one call. A person at VERUS reviews every list and decides what happens with it: nothing you do here sends anything to anyone. This connection builds lists and nothing else. ${AI_LIMITS_TEXT}`;

/** What this caller may use. For an AI connection that is its own short list, never the rest of the API. */
export function operationsFor(caller: ApiCaller): Operation[] {
  return caller.ai ? AI_OPERATIONS.filter((o) => !o.warm || caller.ai!.warmLeads) : OPERATIONS.filter((o) => allowed(o, caller));
}

/** "POST /lists/<id>/export" -> "lists export": what was asked for, without codes. */
export const plainAsked = (asked: string): string => asked.replace(/^[A-Z]+ \//, "").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 80) || "nothing it may do";

/** It asked for something outside its list. Written down, and answered plainly. */
export async function refuseUnknown(admin: SupabaseClient, ai: AiCaller, way: AiWay, asked: string): Promise<string> {
  const warm = /warm.?lead/i.test(asked);
  const message = warm ? "Adding warm leads is switched off for this connection." : `This connection may only build lists. ${AI_LIMITS_TEXT}`;
  await logCall(admin, ai.id, { way, ok: false, what: warm ? "Tried to add a warm lead" : "Tried something it may not do", people: null, message: `${message} It asked for: ${/^DELETE /.test(asked) ? "delete " : ""}${plainAsked(asked)}.` });
  return message;
}

export async function callOperation(admin: SupabaseClient, op: Operation, caller: ApiCaller, args: Record<string, unknown>, way: AiWay): Promise<unknown> {
  const { ai } = caller;
  if (!ai) return runOperation(admin, op, caller, args);
  const o = op as AiOperation;
  try {
    const problem = argumentProblem(o, args);
    if (problem) throw new RecordError(problem, 400);
    const result = await o.run(admin, args, caller);
    const { what, people = null, message = null, refusals } = o.says(args, result);
    await logCall(admin, ai.id, { way, ok: true, what, people, message, refusals });
    return result;
  } catch (raw) {
    const err = asRecordError(raw);
    await logCall(admin, ai.id, { way, ok: false, what: `${o.title}: refused`, people: null, message: err instanceof RecordError ? err.message : "Something went wrong in COMPASS." });
    throw err;
  }
}
