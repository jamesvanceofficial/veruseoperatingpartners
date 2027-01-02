import { NextResponse } from "next/server";
import { checkApiKey } from "@/modules/integrations/apiKeys";
import { AI_MAX_BYTES } from "@/modules/integrations/ai/call";
import { handleMcp, originAllowed } from "@/modules/integrations/mcpServer";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { createAdminClient } from "@/shared/supabase/admin";

const MAX_BYTES = 64 * 1024;

/** Stage 64 — COMPASS as an MCP server. One address, POST only, an API key on every request. */
export async function POST(request: Request) {
  if (!originAllowed(request.headers, SITE_URL)) return NextResponse.json({ error: "Not allowed from another website." }, { status: 403 });
  try {
    const admin = createAdminClient();
    const check = await checkApiKey(admin, request.headers, Date.now(), "mcp");
    if (!check.ok) return NextResponse.json({ error: check.error }, { status: check.status, headers: check.status === 429 ? { "Retry-After": "60" } : check.status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined });
    const body = await request.text();
    if (Buffer.byteLength(body) > (check.caller.ai ? AI_MAX_BYTES : MAX_BYTES)) return NextResponse.json({ error: "That is too much at once." }, { status: 413 });
    const answer = await handleMcp(admin, check.caller, request.headers, body);
    return answer.body === null ? new NextResponse(null, { status: answer.status }) : NextResponse.json(answer.body, { status: answer.status, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[integrations] MCP call failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error" } }, { status: 500 });
  }
}

const notAllowed = () => new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
export { notAllowed as GET, notAllowed as DELETE };
