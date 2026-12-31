import { NextResponse } from "next/server";
import { outreachProvider } from "@/modules/outreach/provider";
import { handleEvents } from "@/modules/outreach/state";
import { createAdminClient } from "@/shared/supabase/admin";

/** Stage 64 — what the outreach email service reports: delivered, bounced, spam, replies. Doesn't exist until one is connected. */
export async function POST(request: Request) {
  const provider = outreachProvider();
  if (!provider) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    const events = await provider.readEvents(request.headers, await request.text());
    if (!events) return NextResponse.json({ error: "The signature is missing or wrong." }, { status: 401 });
    await handleEvents(createAdminClient(), events);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[outreach] event not handled:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Send it again later." }, { status: 500 });
  }
}
