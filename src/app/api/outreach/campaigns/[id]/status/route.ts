import { isUuid } from "@/modules/automation/leads";
import { setCampaign } from "@/modules/outreach/campaigns";
import { outreachProvider } from "@/modules/outreach/provider";
import { handle, problem } from "@/modules/outreach/route";

/** Stage 64 — launch, pause and resume: the owner only, and never while sending is locked. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "owner", "campaign status", async ({ admin, userId, body }) => {
    const { id } = await params;
    if (!isUuid(id)) return problem("That campaign is no longer there. Reload the page.", 404);
    if (body.action !== "launch" && body.action !== "pause" && body.action !== "resume") return problem("Choose what to do.");
    await setCampaign(admin, id, body.action, userId, outreachProvider());
    return { saved: true };
  });
