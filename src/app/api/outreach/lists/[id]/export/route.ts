import { NextResponse } from "next/server";
import { toCsv } from "@/modules/finance/rules";
import { isUuid } from "@/modules/automation/leads";
import { exportRows, getList, listPeople } from "@/modules/outreach/lists";
import { problem } from "@/modules/outreach/route";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

/** Stage 76 — everyone on a list as a CSV file. Staff only: an AI connection has no way to ask for it. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const admin = createAdminClient();
  const list = isUuid(id) ? await getList(admin, id) : null;
  if (!list) return problem("That list is no longer there. Reload the page.", 404);
  const { rows } = await listPeople(admin, id, {});
  const file = list.name.replace(/[^\w -]+/g, "").trim() || "List";
  return new NextResponse(`\uFEFF${toCsv(exportRows(rows))}`, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${file}.csv"`, "Cache-Control": "no-store" } });
}
