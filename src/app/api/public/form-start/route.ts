import { NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { isToken } from "@/modules/automation/leads";
import { tooMany } from "@/modules/automation/rateLimit";
import { oneAtATime, saveStart } from "@/modules/leadForm/starts";
import { emailOk } from "@/modules/leadForm/steps";
import { phoneKey, readAnswers } from "@/modules/qualify/rules";
import { isBot } from "@/modules/tracking/source";

/**
 * Stage 74 — someone typed a phone or an email on the last step of the lead form. Saved so a person can call them;
 * they haven't ticked the agreement, so nothing is sent to them, and no one is alerted. The browser is told nothing.
 */
export async function POST(request: Request) {
  const done = NextResponse.json({ ok: true });
  const body = await request.json().catch(() => null);
  const field = (key: string, max = 200) => (typeof body?.[key] === "string" ? body[key].trim().slice(0, max) : "");
  const [fullName, companyName, email, phone] = [field("fullName"), field("companyName"), field("email"), field("phone", 40)];
  if (!isToken(body?.startToken) || (!emailOk(email) && !phoneKey(phone)) || isBot(request.headers.get("user-agent") ?? "") || tooMany(request, 60, "form-start ")) return done;
  const read = readAnswers(body, fullName, companyName);
  if ("problem" in read || !read.answers.role) return done;
  try {
    await oneAtATime(body.startToken, () => saveStart(createAdminClient(), { token: body.startToken, fullName, companyName, email: emailOk(email) ? email : "", phone, hurts: field("biggestProblem", 500), answers: read.answers, visitId: body.visitId, page: body.page, timeZone: body.timeZone }));
  } catch (err) {
    console.error("[form] started form not saved:", err instanceof Error ? err.message : JSON.stringify(err));
  }
  return done;
}
