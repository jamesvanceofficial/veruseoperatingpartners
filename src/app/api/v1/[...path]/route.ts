import { NextResponse } from "next/server";
import { checkApiKey } from "@/modules/integrations/apiKeys";
import { AI_MAX_BYTES, callOperation, operationsFor, refuseUnknown } from "@/modules/integrations/ai/call";
import { matchRoute } from "@/modules/integrations/operations";
import { RecordError } from "@/modules/integrations/records";
import { createAdminClient } from "@/shared/supabase/admin";

const MAX_BYTES = 64 * 1024;
const refuse = (status: number, error: string) => NextResponse.json({ error }, { status, headers: status === 429 ? { "Retry-After": "60" } : status === 401 ? { "WWW-Authenticate": "Bearer" } : undefined });

/** Stage 64 — COMPASS's own API. The key decides everything: a signed-in browser gets nothing here. */
async function handle(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const admin = createAdminClient();
  try {
    const check = await checkApiKey(admin, request.headers);
    if (!check.ok) return refuse(check.status, check.error);
    const { caller } = check;
    const { path } = await params;
    const found = matchRoute(request.method, path, operationsFor(caller));
    // An AI connection is told plainly what it may do, whatever else it asks for.
    if (caller.ai && (!found || found === "wrong method")) return refuse(403, await refuseUnknown(admin, caller.ai, "api", `${request.method} /${path.join("/")}`));
    if (!found) return refuse(404, "There is nothing at this address.");
    if (found === "wrong method") return refuse(405, "This address doesn't take that kind of request.");
    const { op, id } = found;

    let args: Record<string, unknown>;
    if (op.method === "GET") {
      const query = [...new URL(request.url).searchParams];
      // An address carries only text: whole numbers become numbers where one is expected.
      args = Object.fromEntries(query.map(([k, v]) => [k, op.fields[k]?.type === "integer" && /^\d{1,9}$/.test(v) ? Number(v) : v]));
    } else {
      const raw = await request.text();
      if (Buffer.byteLength(raw) > (caller.ai ? AI_MAX_BYTES : MAX_BYTES)) return refuse(413, "That is too much at once.");
      const body: unknown = (() => {
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      })();
      if (!body || typeof body !== "object" || Array.isArray(body)) return refuse(400, "Send a JSON object.");
      args = body as Record<string, unknown>;
    }
    if (id !== null) args = { ...args, id };
    return NextResponse.json({ data: await callOperation(admin, op, caller, args, "api") }, { status: /^(create|add)_/.test(op.name) ? 201 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    if (err instanceof RecordError) return refuse(err.status, err.message);
    console.error("[integrations] API call failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return refuse(500, "Something went wrong in COMPASS. Try again.");
  }
}

export { handle as GET, handle as POST, handle as PATCH };
// Nothing can be deleted or replaced: answered with a sentence.
export const DELETE = handle;
export const PUT = handle;
