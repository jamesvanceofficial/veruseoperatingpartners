import { after } from "next/server";
import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { deliverEmail } from "@/modules/automation/email";
import { isUuid } from "@/modules/automation/leads";
import { saveSheet } from "@/modules/callScript/data";
import { recordOutcome } from "@/modules/callScript/outcomes";
import { parseSheet } from "@/modules/callScript/script";

type Context = { params: Promise<{ orgId: string }> };
const GONE = "That business is no longer there. Reload the page.";

/** Stage 72 — what was typed in during the call. */
export async function PATCH(request: Request, { params }: Context) {
  const { orgId } = await params;
  return handle(request, "staff", "the call sheet", async ({ admin, userId, body }) => {
    if (!isUuid(orgId)) throw new StaffError(GONE);
    const parsed = parseSheet(body);
    if (!parsed.ok) throw new StaffError(parsed.error);
    await saveSheet(admin, orgId, parsed.value, userId);
    return { saved: true };
  });
}

/** One tap after the call. */
export async function POST(request: Request, { params }: Context) {
  const { orgId } = await params;
  return handle(request, "staff", "the outcome of a call", async ({ admin, userId, body }) => {
    if (!isUuid(orgId)) throw new StaffError(GONE);
    const { message, emails } = await recordOutcome(admin, orgId, userId, body);
    after(async () => {
      for (const email of emails) await deliverEmail(admin, email);
    });
    return { message };
  });
}
