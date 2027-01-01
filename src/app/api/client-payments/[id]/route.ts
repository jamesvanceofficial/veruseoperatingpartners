import { reconcilePath } from "@/modules/opportunities/stageTransition";
import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { setPaymentPaid } from "@/modules/proposals/schedule";

/** Paid or unpaid, by hand (Stage 60). Changes COMPASS only, never Stripe. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (typeof body?.paid !== "boolean") return NextResponse.json({ error: "Say whether it is paid or unpaid." }, { status: 400 });
  try {
    const admin = createAdminClient();
    if (!(await setPaymentPaid(admin, id, body.paid, guard.userId))) return NextResponse.json({ error: "That payment is no longer there. Reload the page." }, { status: 404 });
    await reconcilePath(admin);
    return NextResponse.json({ data: { id, paid: body.paid } });
  } catch (err) {
    console.error("[payments] marking failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "That didn't save. Try again." }, { status: 500 });
  }
}
