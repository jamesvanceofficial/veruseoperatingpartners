import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { isDate } from "@/modules/automation/daysOff";

export async function POST(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  const start = body?.starts_on;
  const end = body?.ends_on || start;
  if (!isDate(start) || !isDate(end)) return NextResponse.json({ error: "Enter a valid date." }, { status: 400 });
  if (end < start) return NextResponse.json({ error: "The last day can't be before the first." }, { status: 400 });

  const { data, error } = await createAdminClient().from("booking_days_off").insert({ starts_on: start, ends_on: end, created_by: guard.userId }).select("id, starts_on, ends_on").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data });
}

export async function DELETE(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const body = await request.json().catch(() => null);
  if (typeof body?.id !== "string") return NextResponse.json({ error: "Nothing to remove." }, { status: 400 });
  const { error } = await createAdminClient().from("booking_days_off").delete().eq("id", body.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ data: { id: body.id } });
}
