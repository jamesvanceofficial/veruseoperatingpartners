import { NextResponse } from "next/server";
import { addLogin, LoginError } from "@/modules/clientPortal/logins";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { firstProblem, text } from "@/shared/validate";

/** Adds a client login and emails the person a link to set their password. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const problem = firstProblem({ name: "", email: "", ...body }, { name: text("The name"), email: text("The email") });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const email = String(body.email).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "That isn't a valid email address." }, { status: 400 });
  if (body.role !== "client_owner" && body.role !== "client_user") return NextResponse.json({ error: "Choose owner or user." }, { status: 400 });
  try {
    return NextResponse.json({ data: await addLogin(createAdminClient(), id, { name: String(body.name).trim().slice(0, 120), email, role: body.role }) });
  } catch (err) {
    if (err instanceof LoginError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[logins] not added:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "The login couldn't be added. Please try again." }, { status: 500 });
  }
}
