// Server-only. The frame of the routes behind Conversations and Settings > Assistant.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin, requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { StaffError } from "./staff";

export async function handle(request: Request, who: "staff" | "owner", what: string, run: (call: { admin: SupabaseClient; userId: string; body: Record<string, unknown> }) => Promise<Record<string, unknown>>): Promise<NextResponse> {
  const guard = await (who === "owner" ? requireAdmin() : requireStaff());
  if (!guard.ok) return guard.response;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  try {
    return NextResponse.json({ data: await run({ admin: createAdminClient(), userId: guard.userId, body: body && typeof body === "object" ? body : {} }) });
  } catch (err) {
    if (err instanceof StaffError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error(`[assistant] ${what} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't work. Try again." }, { status: 500 });
  }
}
