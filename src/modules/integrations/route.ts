// Server-only. The frame of every route behind Settings > Integrations: the
// owner only, plain sentences back, and never a secret in a log.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import type { Actor } from "./audit";

export type AdminCall = { admin: SupabaseClient; actor: Actor & { id: string }; body: Record<string, unknown> };
export const problem = (error: string, status = 400) => NextResponse.json({ error }, { status });
export const GONE = "It's no longer there. Reload the page.";

export async function asAdmin(request: Request, what: string, run: (call: AdminCall) => Promise<NextResponse | Record<string, unknown>>): Promise<NextResponse> {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    const result = await run({ admin: createAdminClient(), actor: { id: guard.userId, label: guard.name }, body: body && typeof body === "object" ? body : {} });
    return result instanceof NextResponse ? result : NextResponse.json({ data: result }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(`[integrations] ${what} failed:`, (err as { message?: string })?.message ?? "unknown error");
    return problem("That didn't work. Try again.", 500);
  }
}

/** One value from the form, trimmed. */
export const field = (body: Record<string, unknown>, key: string, max: number): string => (typeof body[key] === "string" ? (body[key] as string).trim().slice(0, max) : "");
