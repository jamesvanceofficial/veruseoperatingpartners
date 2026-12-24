import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { setOwnerZone } from "@/shared/ownerTime";
import { parseAutomationSettings } from "@/modules/automation/settings";

export async function PATCH(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const parsed = parseAutomationSettings((await request.json().catch(() => null)) ?? {});
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { data, error } = await createAdminClient().from("automation_settings").update(parsed.value).eq("id", 1).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Settings were not saved. Reload and try again." }, { status: 500 });
  setOwnerZone(parsed.value.booking_time_zone);
  return NextResponse.json({ data: parsed.value });
}
