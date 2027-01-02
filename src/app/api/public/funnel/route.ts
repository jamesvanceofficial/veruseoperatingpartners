import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { SENT } from "@/modules/leadForm/steps";
import { isUuid } from "@/modules/automation/leads";
import { isBot } from "@/modules/tracking/source";

/** Steps only the browser can see. Everything else comes from our own records (fn_funnel_reconcile). */
const STEPS = ["form_submitted", "assessment_started", "question_answered", "result_viewed", "booking_clicked", "form_step", "next_assessment", "next_booking"];

/**
 * Stage 54 — one funnel step from a public page. No personal details: the
 * anonymous visit id, the step, and for an answer its number and value.
 * Written once per person; changing an answer with Back updates its value.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const done = NextResponse.json({ ok: true });
  const step = STEPS.find((s) => s === body?.step);
  if (!step || !isUuid(body?.visitId) || isBot(request.headers.get("user-agent") ?? "")) return done;
  const answer = step === "question_answered";
  const form = step === "form_step";
  const question = answer || form ? Number(body.question) : 0;
  const value = answer && body.value !== null ? Number(body.value) : null;
  if (answer && (!Number.isInteger(question) || question < 1 || question > 20 || (value !== null && ![0, 1, 2, 3].includes(value)))) return done;

  if (form && (!Number.isInteger(question) || question < 1 || question > SENT)) return done;

  const admin = createAdminClient();
  // A browser that has already sent a form is that lead's person.
  let { data: lead } = await admin.from("leads").select("id, person_id").eq("visit_id", body.visitId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!lead) {
    // Stage 62 — so is one whose form was kept with a lead we already had.
    const { data: again } = await admin.from("lead_submissions").select("lead_id").eq("visit_id", body.visitId).order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (again) ({ data: lead } = await admin.from("leads").select("id, person_id").eq("id", again.lead_id).maybeSingle());
  }
  const save = () => admin
    .from("funnel_events")
    .upsert(
      { person_id: lead?.person_id ?? body.visitId, lead_id: lead?.id ?? null, step, question_number: question, answer_value: value },
      { onConflict: "person_id,step,question_number", ignoreDuplicates: !answer }
    );
  const { error } = await save();
  // The form's first question is on screen as soon as the page is, often before the visit itself is saved: tried again in a moment.
  if (error?.code === "23503" && form) after(async () => {
    for (const ms of [1000, 3000]) {
      await new Promise((r) => setTimeout(r, ms));
      if (!(await save()).error) return;
    }
  });
  // 23503: a browser whose visit was never recorded. There is no one to count.
  if (error && error.code !== "23503") console.error("[marketing] funnel step not saved:", error.message);
  return done;
}
