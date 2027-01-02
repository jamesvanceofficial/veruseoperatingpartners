// Server-only. The call script of one business (Stage 72): its facts, the two lines written for it, what is typed
// in during the call, and the master script in Settings.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { pickTimes, WriteError, writeCallLines, type Deps } from "@/modules/assistant/brain";
import { hasPrice } from "@/modules/assistant/rules";
import { getDeps } from "@/modules/assistant/setup";
import { StaffError } from "@/modules/assistant/staff";
import { getLead } from "@/modules/assistant/store";
import { getAssessmentReport } from "@/modules/assessments/data";
import { weakestAreas } from "@/modules/assessments/freeAssessment";
import { getOpenSlots } from "@/modules/automation/booking";
import { getAutomationSettings } from "@/modules/automation/settings";
import { isTimeZone } from "@/modules/automation/time";
import { PLATFORMS } from "@/modules/marketing/home/platforms";
import { listAnswers } from "@/modules/marketingOps/data";
import { cameFrom, NOT_LOADED } from "@/modules/marketingOps/names";
import { getNameFinder } from "@/modules/marketingOps/nameStore";
import { businessTypeLabel, teamSizeLabel } from "@/modules/qualify/rules";
import { ownerZone } from "@/shared/ownerTime";
import type { Pair } from "./lines";
import { buildScript, EMPTY_SHEET, SHEET_FIELDS, withChanges, type Facts, type Script, type Sheet, type Words } from "./script";

const need = <T,>({ data, error }: { data: unknown; error: unknown }): T => {
  if (error) throw error;
  return data as T;
};

// ---------- the master script ----------

export const getWords = async (db: SupabaseClient): Promise<Words> => withChanges(need<{ words: unknown } | null>(await db.from("call_script").select("words").eq("id", 1).maybeSingle())?.words);
export const saveWords = async (admin: SupabaseClient, changes: Words, userId: string): Promise<void> => void need(await admin.from("call_script").update({ words: changes, updated_at: new Date().toISOString(), updated_by: userId }).eq("id", 1));

// ---------- one business ----------

type SheetRow = { hurts: string | null; number: string | null; wants: string | null; deciders: string | null; saved_at: string | null; heard: (Partial<Sheet> & { at?: string }) | null; opening_reason: string | null; first_question: string | null; lines_for: string | null };
export type SavedSheet = { sheet: Sheet; savedAt: string | null; /** From a recorded call, waiting to be confirmed. */ heard: (Sheet & { at: string | null }) | null };

const readSheetRow = async (db: SupabaseClient, orgId: string) => need<SheetRow | null>(await db.from("call_sheets").select("hurts, number, wants, deciders, saved_at, heard, opening_reason, first_question, lines_for").eq("org_id", orgId).maybeSingle());
export const fields = (r: Partial<Record<keyof Sheet, string | null>> | null): Sheet => Object.fromEntries(SHEET_FIELDS.map(({ key }) => [key, r?.[key] ?? ""])) as Sheet;
const savedFrom = (r: SheetRow | null): SavedSheet => ({ sheet: r ? fields(r) : EMPTY_SHEET, savedAt: r?.saved_at ?? null, heard: r?.heard ? { ...fields(r.heard), at: r.heard.at ?? null } : null });
export const getSheet = async (db: SupabaseClient, orgId: string): Promise<SavedSheet> => savedFrom(await readSheetRow(db, orgId));

/** Saving is also how what the assistant heard is confirmed. */
export async function saveSheet(admin: SupabaseClient, orgId: string, sheet: Sheet, userId: string): Promise<void> {
  need(await admin.from("call_sheets").upsert({ org_id: orgId, ...sheet, heard: null, saved_at: new Date().toISOString(), saved_by: userId }, { onConflict: "org_id" }));
}

type Business = { org_id: string; name: string; lead_id: string | null; contact_name: string | null; email: string | null; phone: string | null; opportunity_id: string | null; business_type: string | null; business_type_other: string | null; team_size: string | null; started_at: string | null };

type Start = { first_source: string | null; utm_source: string | null; utm_campaign: string | null; utm_content: string | null; utm_term: string | null; time_zone: string | null };

/** What the record knows, and the answers the assistant may write from. null: no such business. */
export async function getFacts(admin: SupabaseClient, orgId: string): Promise<{ facts: Facts; answers: string[] } | null> {
  const b = need<Business | null>(await admin.from("v_businesses").select("org_id, name, lead_id, contact_name, email, phone, opportunity_id, business_type, business_type_other, team_size, started_at").eq("org_id", orgId).maybeSingle());
  if (!b) return null;
  const [lead, done, record, settings, find] = await Promise.all([
    getLead(admin, b.lead_id),
    admin.from("assessments").select("id, completed_at").eq("org_id", orgId).eq("status", "completed").order("completed_at", { ascending: false }).limit(1).maybeSingle().then((r) => need<{ id: string; completed_at: string | null } | null>(r)),
    b.opportunity_id ? admin.from("opportunities").select("pain_points").eq("id", b.opportunity_id).maybeSingle().then((r) => need<{ pain_points: string | null } | null>(r)) : null,
    getAutomationSettings(admin),
    getNameFinder(admin),
  ]);
  // Stage 74: no lead yet, so what the form noted when they started it.
  const start = !lead && b.started_at ? need<Start | null>(await admin.from("form_starts").select("first_source, utm_source, utm_campaign, utm_content, utm_term, time_zone").eq("org_id", orgId).order("created_at", { ascending: false }).limit(1).maybeSingle()) : null;
  const from = lead ?? start;
  const [slots, report, answers] = await Promise.all([getOpenSlots(admin, settings), done ? getAssessmentReport(admin, done.id) : null, done ? listAnswers(admin, done.id) : []]);
  const zoneKnown = isTimeZone(from?.time_zone);
  const zone = zoneKnown ? from!.time_zone! : ownerZone();
  const came = from ? cameFrom({ source: from.utm_source ?? from.first_source, campaign: from.utm_campaign, adSet: from.utm_term, ad: from.utm_content }, find) : { ad: null };
  const assessed = Boolean(report?.categoryScores.length);
  const facts: Facts = {
    contactName: lead?.full_name ?? b.contact_name, company: lead?.company_name || b.name,
    cameAt: assessed ? (done!.completed_at ?? lead?.created_at ?? null) : (lead?.created_at ?? b.started_at),
    started: !lead && b.started_at !== null,
    zone, zoneKnown, ownerZone: ownerZone(),
    ad: came.ad === NOT_LOADED ? null : came.ad, adSetId: from?.utm_term ?? null,
    score: report?.assessment.enterprise_score ?? null, band: report?.bandLabel ?? null, assessed,
    weakest: report ? weakestAreas(report.categoryScores).map((c) => ({ name: c.categoryName, score: c.rawScore })) : [],
    hurts: record?.pain_points?.trim() || null,
    businessType: b.business_type, businessTypeLabel: businessTypeLabel(b.business_type, b.business_type_other), teamLabel: teamSizeLabel(b.team_size),
    times: pickTimes(slots, zone, "", "any").slice(0, 2), phone: b.phone, email: lead?.email || b.email,
  };
  return { facts, answers: answers.filter((a) => a.value !== null && a.value <= 1).map((a) => `${a.question} They answered: ${a.answer}`) };
}

// ---------- the two lines written for them ----------

const record = (f: Facts, answers: string[]): string =>
  [
    f.businessTypeLabel && `Kind of business: ${f.businessTypeLabel}`, f.teamLabel && `People in the business: ${f.teamLabel}`, f.ad && `The ad they clicked: ${f.ad}`,
    f.assessed && `They finished our business assessment. Weakest areas, worst first: ${f.weakest.map((w) => w.name).join(", ")}`, f.hurts && `What they wrote about what hurts: ${f.hurts}`,
    answers.length > 0 && `Answers that show a weak spot:\n${answers.join("\n")}`,
  ].filter(Boolean).join("\n");

const RUNS_IT = /\b(?:we|verus|i)(?:'ll| will| can)? (?:run|manage|operate|take over) (?:your|the) (?:business|company)|\bguarantee|\bpromise/i;
/** Pure. Written lines are used only when they hold no price, no figure that isn't on record, no other company and no promise. */
export function checkLines(l: Pair, source: string): Pair | null {
  const all = `${l.reason} ${l.question}`;
  const known = new Set(source.match(/\d+/g) ?? []);
  const named = PLATFORMS.some((p) => all.toLowerCase().includes(p.name.toLowerCase()));
  const bad = !l.reason || !l.question || !/\?$/.test(l.question) || /[[\]{}]/.test(all) || hasPrice(all) || RUNS_IT.test(all) || named || (all.match(/\d+/g) ?? []).some((d) => !known.has(d));
  return bad ? null : l;
}

const WAIT = 15_000;
/** The assistant's two lines, written once and kept until their answers change. null: the prepared lines stand. */
export async function getLines(admin: SupabaseClient, deps: Deps, orgId: string, facts: Facts, answers: string[], row: SheetRow | null): Promise<Pair | null> {
  const source = record(facts, answers);
  const hash = createHash("sha256").update(source).digest("hex");
  if (row?.lines_for === hash) return row.opening_reason && row.first_question ? { reason: row.opening_reason, question: row.first_question } : null;
  if (!deps.ask || !source) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const work = (async () => {
    const lines = checkLines(await writeCallLines(admin, deps, source), source);
    need(await admin.from("call_sheets").upsert({ org_id: orgId, opening_reason: lines?.reason ?? null, first_question: lines?.question ?? null, lines_for: hash }, { onConflict: "org_id" }));
    return lines;
  })().catch((err) => {
    console.error("[call script] lines not written:", err instanceof WriteError || err instanceof Error ? err.message : JSON.stringify(err));
    return null;
  });
  // Nobody waits on a slow model with a phone in their hand; what it writes is there the next time.
  const lines = await Promise.race([work, new Promise<null>((done) => (timer = setTimeout(() => done(null), WAIT)))]);
  clearTimeout(timer);
  return lines;
}

export type ScriptFor = SavedSheet & { facts: Facts; script: Script; /** The assistant wrote the opening reason and first question. */ written: boolean };
export async function getScript(admin: SupabaseClient, orgId: string, given?: Deps, now = new Date()): Promise<ScriptFor> {
  const [got, words, row, deps] = await Promise.all([getFacts(admin, orgId), getWords(admin), readSheetRow(admin, orgId), given ?? getDeps(admin)]);
  if (!got) throw new StaffError("That business is no longer there. Reload the page.");
  const written = await getLines(admin, deps, orgId, got.facts, got.answers, row);
  return { ...savedFrom(row), facts: got.facts, script: buildScript(words, got.facts, now, written), written: Boolean(written) };
}
