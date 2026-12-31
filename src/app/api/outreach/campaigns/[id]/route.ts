import { isUuid } from "@/modules/automation/leads";
import { saveSteps } from "@/modules/outreach/campaigns";
import { handle, problem } from "@/modules/outreach/route";

/** Stage 64 — the name and the emails of a campaign. What was sent already keeps the words it was sent with. */
export const PATCH = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "staff", "campaign change", async ({ admin, body }) => {
    const { id } = await params;
    if (!isUuid(id)) return problem("That campaign is no longer there. Reload the page.", 404);
    const steps = (Array.isArray(body.steps) ? body.steps : []).map((s: Record<string, unknown> | null) => ({ number: Number(s?.number), day_offset: s?.day_offset === "" ? NaN : Number(s?.day_offset), subject: String(s?.subject ?? ""), body: String(s?.body ?? "") }));
    await saveSteps(admin, id, { ...(typeof body.name === "string" ? { name: body.name } : {}), steps });
    return { saved: true };
  });
