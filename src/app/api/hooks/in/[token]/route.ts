import { NextResponse } from "next/server";
import { isToken } from "@/modules/automation/leads";
import { MAX_INBOUND_BYTES, receive } from "@/modules/integrations/inbound";
import { createAdminClient } from "@/shared/supabase/admin";

/** Stage 64 — webhooks in. The address finds the webhook; the secret or signature is what lets a call through. */
export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!isToken(token)) return NextResponse.json({ error: "Not found." }, { status: 404 });
  try {
    if (Number(request.headers.get("content-length") ?? 0) > MAX_INBOUND_BYTES) return NextResponse.json({ error: "That is too much at once." }, { status: 413 });
    const body = await request.text();
    if (Buffer.byteLength(body) > MAX_INBOUND_BYTES) return NextResponse.json({ error: "That is too much at once." }, { status: 413 });
    const answer = await receive(createAdminClient(), token, request.headers, body);
    return NextResponse.json(answer.body, { status: answer.status });
  } catch (err) {
    console.error("[integrations] inbound webhook failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Something went wrong in COMPASS. Send it again later." }, { status: 500 });
  }
}
