import { NextResponse } from "next/server";
import { isUuid } from "@/modules/automation/leads";
import { getAiConnection } from "@/modules/integrations/ai/connections";
import { connectGuide } from "@/modules/integrations/ai/guide";
import { toPdf } from "@/modules/integrations/ai/pdf";
import { GONE, problem } from "@/modules/integrations/route";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { requireAdmin } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

/** The "Connect an AI" page as a file. It holds no key. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const c = isUuid(id) ? await getAiConnection(createAdminClient(), id) : null;
  if (!c) return problem(GONE, 404);
  const title = `Connect ${c.name} to COMPASS`;
  return new NextResponse(toPdf(connectGuide(c, SITE_URL), title) as BodyInit, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${title.replace(/[^\w -]+/g, "").trim()}.pdf"`, "Cache-Control": "no-store" } });
}
