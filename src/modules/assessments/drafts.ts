// Server-only. Stage 67: free assessments that were started and not finished.
import type { SupabaseClient } from "@supabase/supabase-js";
import { newToken } from "@/modules/automation/email";
import { getLeadByToken, isToken, isUuid, type Lead } from "@/modules/automation/leads";
import { getSubmission } from "@/modules/qualify/repeat";

export type Draft = { id: string; token: string; form_token: string; lead_id: string; answers: Record<string, number | null>; position: number; last_answer_at: string; finished_at: string | null; created_at: string };

const QUESTIONS = 20;

/** Only what an answer can be: known-looking ids, 0 to 3 or null, at most one per question. */
export function readDraftAnswers(value: unknown): Record<string, number | null> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > QUESTIONS || entries.some(([id, v]) => !isUuid(id) || (v !== null && ![0, 1, 2, 3].includes(v as number)))) return null;
  return Object.fromEntries(entries) as Record<string, number | null>;
}

/** The lead behind the token a form gave this browser: its own, or a repeat form's. */
async function leadBehind(admin: SupabaseClient, formToken: string): Promise<Lead | null> {
  return (await getLeadByToken(admin, formToken)) ?? (await getSubmission(admin, formToken))?.lead ?? null;
}

export async function saveDraft(admin: SupabaseClient, formToken: string, answers: Record<string, number | null>, position: number, now = new Date()): Promise<boolean> {
  if (!isToken(formToken)) return false;
  const row = { answers, position: Math.min(Math.max(Math.trunc(position) || 0, 0), QUESTIONS), last_answer_at: now.toISOString() };
  const { data, error } = await admin.from("assessment_drafts").update(row).eq("form_token", formToken).is("finished_at", null).select("id");
  if (error) throw error;
  if (data?.length) return true;
  const lead = await leadBehind(admin, formToken);
  if (!lead) return false;
  const { error: addError } = await admin.from("assessment_drafts").insert({ token: newToken(), form_token: formToken, lead_id: lead.id, ...row });
  // Already there: finished, so there is nothing left to save.
  if (addError && addError.code !== "23505") throw addError;
  return !addError;
}

const one = async (admin: SupabaseClient, column: "token" | "form_token", value: unknown): Promise<Draft | null> => {
  if (!isToken(value)) return null;
  const { data, error } = await admin.from("assessment_drafts").select("*").eq(column, value).maybeSingle();
  if (error) throw error;
  return (data as Draft) ?? null;
};
export const getDraftByForm = (admin: SupabaseClient, formToken: unknown) => one(admin, "form_token", formToken);
export const getDraftByLink = (admin: SupabaseClient, token: unknown) => one(admin, "token", token);

export async function finishDraft(admin: SupabaseClient, formToken: string): Promise<void> {
  const { error } = await admin.from("assessment_drafts").update({ finished_at: new Date().toISOString() }).eq("form_token", formToken).is("finished_at", null);
  if (error) throw error;
}

/** Who an emailed link belongs to, as the form had it. */
export async function detailsOf(admin: SupabaseClient, draft: Draft): Promise<{ token: string; fullName: string; companyName: string; email: string; phone: string } | null> {
  const lead = await getLeadByToken(admin, draft.form_token);
  const form = lead ?? (await getSubmission(admin, draft.form_token))?.submission ?? null;
  return form ? { token: draft.form_token, fullName: form.full_name, companyName: form.company_name, email: form.email, phone: "" } : null;
}
