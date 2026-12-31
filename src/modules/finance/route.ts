// Server-only. The frame of every Finance route: the owner only, plain sentences back.
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAdmin } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { FinanceError, type Body } from "./actions";

export async function asOwner(request: Request, run: (admin: SupabaseClient, body: Body, userId: string) => Promise<{ id: string }>): Promise<NextResponse> {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  const body = (await request.json().catch(() => null)) as Body | null;
  try {
    return NextResponse.json({ data: await run(createAdminClient(), body && typeof body === "object" ? body : {}, guard.userId) });
  } catch (err) {
    if (err instanceof FinanceError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[finance] not saved:", (err as { message?: string })?.message ?? "unknown error");
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }
}
