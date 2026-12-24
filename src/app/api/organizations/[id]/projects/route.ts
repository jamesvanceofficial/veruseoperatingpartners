import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { listProjectOptions } from "@/modules/projects/data";

/** Powers the task form's org-dependent project dropdown. Only staff forms use it, so only staff may read it. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id: orgId } = await params;
  const supabase = await createServerSupabase();
  try {
    const data = await listProjectOptions(supabase, orgId);
    return NextResponse.json({ data });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load projects.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
