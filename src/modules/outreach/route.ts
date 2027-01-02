// Server-only. The frame of the routes behind Marketing > Outreach.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin, requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { OutreachError } from "./campaigns";
import { ListNameError } from "./importer";

export const problem = (error: string, status = 400) => NextResponse.json({ error }, { status });

export async function handle(request: Request, who: "staff" | "owner", what: string, run: (call: { admin: SupabaseClient; userId: string; body: Record<string, unknown> }) => Promise<NextResponse | Record<string, unknown>>): Promise<NextResponse> {
  const guard = await (who === "owner" ? requireAdmin() : requireStaff());
  if (!guard.ok) return guard.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    const result = await run({ admin: createAdminClient(), userId: guard.userId, body: body && typeof body === "object" ? body : {} });
    return result instanceof NextResponse ? result : NextResponse.json({ data: result });
  } catch (err) {
    if (err instanceof OutreachError || err instanceof ListNameError) return problem(err.message);
    console.error(`[outreach] ${what} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    return problem("That didn't work. Try again.", 500);
  }
}
