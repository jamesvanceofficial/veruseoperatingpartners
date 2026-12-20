import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

/** Marks a call as held (or not). An online booking that isn't marked held gets the missed-call email the next morning. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (typeof body?.held !== "boolean") return NextResponse.json({ error: "Nothing to save." }, { status: 400 });

  const { data, error } = await createAdminClient()
    .from("meetings")
    .update({ held_at: body.held ? new Date().toISOString() : null })
    .eq("id", id)
    .select("id, held_at")
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Meeting not found." }, { status: 404 });
  return NextResponse.json({ data });
}
