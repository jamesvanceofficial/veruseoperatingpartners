import { NextResponse } from "next/server";
import { changeLoginRole, LoginError, removeAccess, resendInvite } from "@/modules/clientPortal/logins";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

type Params = { params: Promise<{ id: string; loginId: string }> };

async function run(params: Params["params"], work: (admin: ReturnType<typeof createAdminClient>, orgId: string, loginId: string) => Promise<unknown>) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;
  const { id, loginId } = await params;
  try {
    return NextResponse.json({ data: (await work(createAdminClient(), id, loginId)) ?? { ok: true } });
  } catch (err) {
    if (err instanceof LoginError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[logins] not changed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Please try again." }, { status: 500 });
  }
}

/** { role } changes owner or user; { invite: true } sends a new link, and gives access back if it had been removed. */
export async function PATCH(request: Request, { params }: Params) {
  const body = await request.json().catch(() => null);
  return run(params, async (admin, orgId, loginId) => {
    if (body?.invite === true) return resendInvite(admin, orgId, loginId);
    if (body?.role !== "client_owner" && body?.role !== "client_user") throw new LoginError("Choose owner or user.");
    return changeLoginRole(admin, orgId, loginId, body.role);
  });
}

/** Removes access. The person and everything they wrote stay. */
export async function DELETE(_request: Request, { params }: Params) {
  return run(params, removeAccess);
}
