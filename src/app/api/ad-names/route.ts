import { NextResponse } from "next/server";
import { checkName, type AdNameKind } from "@/modules/marketingOps/names";
import { renameAd } from "@/modules/marketingOps/nameStore";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

const KINDS: AdNameKind[] = ["campaign", "ad_set", "ad"];

/** "Rename" on a campaign, ad set or ad. Changes only what COMPASS calls it, nothing at Facebook. */
export async function PATCH(request: Request) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;
  const body = (await request.json().catch(() => null)) as { kind?: unknown; code?: unknown; name?: unknown } | null;
  const kind = KINDS.find((k) => k === body?.kind);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!kind || !code || code.length > 200) return NextResponse.json({ error: "That campaign or ad wasn't found. Reload the page." }, { status: 400 });
  const checked = checkName(body?.name);
  if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
  try {
    await renameAd(createAdminClient(), kind, code, checked.name, guard.userId);
    return NextResponse.json({ data: { name: checked.name } });
  } catch (err) {
    console.error("[marketing] name not saved:", (err as { message?: string })?.message ?? "unknown error");
    return NextResponse.json({ error: "The name wasn't saved. Please try again." }, { status: 500 });
  }
}
