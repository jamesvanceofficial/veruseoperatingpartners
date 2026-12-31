import { NextResponse } from "next/server";
import { getDeps, webOn } from "@/modules/assistant/setup";
import { chatTooMany } from "@/modules/assistant/rate";
import { ChatError, openChat, readChat, saveDetails, sendChat } from "@/modules/assistant/web";
import { readRefQuietly } from "@/modules/outreach/state";
import { AGREEMENT_MISSED, readConsent } from "@/modules/qualify/consent";
import { readAnswers } from "@/modules/qualify/rules";
import { createAdminClient } from "@/shared/supabase/admin";

const no = (error: string, status: number) => NextResponse.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const OFF = "The chat is closed right now. You can write to us on the Contact page.";

/** Stage 67 — whether the chat button shows at all. */
export async function GET() {
  try {
    const deps = await getDeps(createAdminClient());
    return NextResponse.json({ on: webOn(deps), name: deps.settings.name }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ on: false });
  }
}

/** The website chat. The conversation's own random key is the only credential. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  if (!body || (action !== "open" && action !== "read" && action !== "send" && action !== "details")) return no("That can't be read.", 400);
  // Looking for the owner's answer is cheap and frequent; everything else is counted per address.
  if (action !== "read" && chatTooMany(request, action)) return no("That's a lot at once. Please wait a little, or write to us on the Contact page.", 429);
  const admin = createAdminClient();
  try {
    const deps = await getDeps(admin);
    if (action === "read") return NextResponse.json({ data: await readChat(admin, deps, body.token) }, { headers: { "Cache-Control": "no-store" } });
    if (!webOn(deps)) return no(OFF, 503);
    if (action === "open") {
      const state = await openChat(admin, deps, body);
      return state ? NextResponse.json({ data: state }) : no(OFF, 403);
    }
    if (action === "send") return NextResponse.json({ data: await sendChat(admin, deps, body.token, body.text) });

    const field = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "");
    const [fullName, companyName, email] = [field("fullName", 200), field("companyName", 200), field("email", 200)];
    if (!fullName || !companyName) return no("Please add your name and your company.", 400);
    if (!/^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/.test(email)) return no("Please check your email address.", 400);
    const read = readAnswers(body, fullName, companyName);
    if ("problem" in read) return no(read.problem, 400);
    const consent = readConsent(body);
    if (!consent) return no(AGREEMENT_MISSED, 400);
    const { state, newLead } = await saveDetails(admin, deps, body.token, { fullName, companyName, email, phone: field("phone", 40), answers: read.answers, consent, siteOrigin: new URL(request.url).origin, page: body.page, visitId: body.visitId, timeZone: body.timeZone, ref: await readRefQuietly(admin, request) });
    // `newLead` is the one thing the page may report to the ad tags.
    return NextResponse.json({ data: state, newLead });
  } catch (err) {
    if (err instanceof ChatError) return no(err.message, err.status);
    console.error("[assistant] chat failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return no("That didn't go through. Please try again in a moment.", 500);
  }
}
