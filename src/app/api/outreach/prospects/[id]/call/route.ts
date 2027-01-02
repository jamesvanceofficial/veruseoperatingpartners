import { after } from "next/server";
import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { deliverEmail } from "@/modules/automation/email";
import { isUuid } from "@/modules/automation/leads";
import { recordColdOutcome, saveColdSheet } from "@/modules/callScript/cold";
import { parseSheet } from "@/modules/callScript/script";

type Context = { params: Promise<{ id: string }> };
const GONE = "That person is no longer there. Reload the page.";

/** Stage 77 — what was typed in while calling somebody on a list. */
export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  return handle(request, "staff", "the call notes", async ({ admin, body }) => {
    if (!isUuid(id)) throw new StaffError(GONE);
    const parsed = parseSheet(body);
    if (!parsed.ok) throw new StaffError(parsed.error);
    await saveColdSheet(admin, id, parsed.value);
    return { saved: true };
  });
}

/** One tap after the call, or the open times for a walkthrough. */
export async function POST(request: Request, { params }: Context) {
  const { id } = await params;
  const list = new URL(request.url).searchParams.get("list");
  return handle(request, "staff", "the outcome of a call", async ({ admin, userId, body }) => {
    if (!isUuid(id)) throw new StaffError(GONE);
    const { emails, ...says } = await recordColdOutcome(admin, id, isUuid(list) ? list : null, userId, body);
    after(async () => {
      for (const email of emails) await deliverEmail(admin, email);
    });
    return says;
  });
}
