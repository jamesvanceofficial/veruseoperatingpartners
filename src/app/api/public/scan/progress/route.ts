import { NextResponse } from "next/server";
import { getDraftByForm, readDraftAnswers, saveDraft } from "@/modules/assessments/drafts";
import { createAdminClient } from "@/shared/supabase/admin";

/** Stage 67 — keeps the free assessment's answers so far, or reads them back. The form's own token is the only credential. */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const admin = createAdminClient();
  try {
    if (body?.read === true) {
      const draft = await getDraftByForm(admin, token);
      return NextResponse.json({ data: draft && !draft.finished_at ? { answers: draft.answers, position: draft.position } : null }, { headers: { "Cache-Control": "no-store" } });
    }
    const answers = readDraftAnswers(body?.answers);
    if (!answers) return NextResponse.json({ error: "These answers can't be read." }, { status: 400 });
    return NextResponse.json({ ok: await saveDraft(admin, token, answers, Number(body?.position)) });
  } catch (err) {
    console.error("[assessment] answers not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Not saved." }, { status: 500 });
  }
}
