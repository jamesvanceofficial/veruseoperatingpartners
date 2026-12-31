import { isUuid } from "@/modules/automation/leads";
import { takeOut } from "@/modules/outreach/campaigns";
import { handle, problem } from "@/modules/outreach/route";
import { readTags } from "@/modules/outreach/rules";
import { getProspect, markReplied, unsubscribeProspect } from "@/modules/outreach/state";

/** Stage 64 — the buttons on a prospect's page: "Replied", "Unsubscribe", "Take out of the campaign", and their tags. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "staff", "prospect change", async ({ admin, body }) => {
    const { id } = await params;
    const p = isUuid(id) ? await getProspect(admin, { id }) : null;
    if (!p) return problem("That prospect is no longer there. Reload the page.", 404);
    if (body.action === "replied") await markReplied(admin, p, typeof body.text === "string" && body.text.trim() ? body.text.trim().slice(0, 5000) : null, false);
    else if (body.action === "unsubscribe") await unsubscribeProspect(admin, p);
    else if (body.action === "take_out") await takeOut(admin, p.id);
    else if (body.action === "tags") {
      const { error } = await admin.from("outreach_prospects").update({ tags: readTags(body.tags) }).eq("id", p.id);
      if (error) throw error;
    } else return problem("Choose what to do.");
    return { saved: true };
  });
