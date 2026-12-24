import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { emptyToNull, numberOrNull } from "@/shared/format";
import { ORG_TYPES, ORG_STATUSES } from "@/modules/organizations/labels";
import { amount, firstProblem } from "@/shared/validate";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const problem = firstProblem(body, {
    employee_count_estimate: amount("Employee count", { whole: true }),
    annual_revenue_estimate: amount("Annual revenue"),
    location_count: amount("Number of locations", { whole: true }),
  });
  if (problem) return NextResponse.json({ error: problem }, { status: 400 });
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  if (!name) return NextResponse.json({ error: "Organization name is required." }, { status: 400 });
  if (!ORG_TYPES.includes(body.type)) return NextResponse.json({ error: "Invalid organization type." }, { status: 400 });
  if (!ORG_STATUSES.includes(body.status)) return NextResponse.json({ error: "Invalid organization status." }, { status: 400 });

  const referredByOrgId = emptyToNull(body.referred_by_org_id);
  if (referredByOrgId === id) {
    return NextResponse.json({ error: "An organization cannot be referred by itself." }, { status: 400 });
  }

  const admin = createAdminClient();
  const { error } = await admin
    .from("organizations")
    .update({
      name,
      type: body.type,
      status: body.status,
      industry: emptyToNull(body.industry),
      website: emptyToNull(body.website),
      phone: emptyToNull(body.phone),
      primary_address: emptyToNull(body.primary_address),
      employee_count_estimate: numberOrNull(body.employee_count_estimate),
      annual_revenue_estimate: numberOrNull(body.annual_revenue_estimate),
      location_count: numberOrNull(body.location_count),
      source: emptyToNull(body.source),
      referred_by_org_id: referredByOrgId,
      assigned_owner: emptyToNull(body.assigned_owner),
      notes: emptyToNull(body.notes),
    })
    .eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: { id } });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const admin = createAdminClient();
  // A client login must belong to a company (a rule in the database), so the
  // delete would fail there with a raw error. Say what's in the way instead.
  const { count, error: loginError } = await admin.from("profiles").select("id", { count: "exact", head: true }).eq("org_id", id).is("access_removed_at", null);
  if (loginError) return NextResponse.json({ error: "Could not check this company's logins. Try again." }, { status: 500 });
  if (count) return NextResponse.json({ error: `This company has ${count} client ${count === 1 ? "login" : "logins"}. Remove ${count === 1 ? "it" : "them"} first, then delete the company.` }, { status: 409 });
  // Every org-scoped table's org_id FK is ON DELETE CASCADE — the DB
  // handles removing contacts, opportunities, assessments (and their
  // answers/scores), and everything else hanging off this org.
  const { error } = await admin.from("organizations").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: { id } });
}
