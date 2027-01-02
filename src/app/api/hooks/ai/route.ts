import { NextResponse } from "next/server";
import { AI_MAX_BYTES } from "@/modules/integrations/ai/call";
import { takePost } from "@/modules/integrations/ai/post";
import { checkApiKey } from "@/modules/integrations/apiKeys";
import { RecordError } from "@/modules/integrations/records";
import { createAdminClient } from "@/shared/supabase/admin";

const refuse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: status === 429 ? { "Retry-After": "60" } : status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined });

/** Stage 76 — the post address: one person or a batch from an AI connection, for tools that can only send data. The key goes in Authorization or X-Api-Key, never in the address. */
export async function POST(request: Request) {
  try {
    const admin = createAdminClient();
    const plain = request.headers.get("x-api-key");
    const check = await checkApiKey(admin, plain && !request.headers.has("authorization") ? new Headers({ authorization: `Bearer ${plain}` }) : request.headers, Date.now(), "post");
    if (!check.ok) return refuse(check.status, check.error);
    if (!check.caller.ai) return refuse(403, "This address is for AI connections only.");
    const raw = await request.text();
    if (Buffer.byteLength(raw) > AI_MAX_BYTES) return refuse(413, "That is too much at once. Send fewer people per call.");
    return NextResponse.json({ data: await takePost(admin, check.caller, raw) }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof RecordError) return refuse(err.status, err.message);
    console.error("[ai] post failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return refuse(500, "Something went wrong in COMPASS. Try again.");
  }
}
