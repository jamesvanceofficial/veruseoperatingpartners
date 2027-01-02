import { isUuid } from "@/modules/automation/leads";
import { takeOut } from "@/modules/outreach/campaigns";
import { handle, problem } from "@/modules/outreach/route";
import { readTags } from "@/modules/outreach/rules";
import { getProspect, markReplied, unsubscribeProspect } from "@/modules/outreach/state";

/** Stage 64 — the buttons on a prospect's page: "Replied", "Unsubscribe", "Take out of the campaign", their tags, and two people with one phone number. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "staff", "prospect change", async ({ admin, body }) => {
    const { id } = await params;
    const p = isUuid(id) ? await getProspect(admin, { id }) : null;
    if (!p) return problem("That prospect is no longer there. Reload the page.", 404);
    if (body.action === "replied") await markReplied(admin, p, typeof body.text === "string" && body.text.trim() ? body.text.trim().slice(0, 5000) : null, false);
    else if (body.action === "unsubscribe") await unsubscribeProspect(admin, p);
    else if (body.action === "take_out") await takeOut(admin, p.id);
    else if (body.action === "merge") {
      const { data, error } = await admin.rpc("fn_prospect_merge", { p_keep: p.id, p_other: p.phone_of });
      if (error) throw error;
      if (!data) return problem("The other person is no longer there. Reload the page.");
    } else if (body.action === "keep_both") {
      const { error } = await admin.from("outreach_prospects").update({ phone_of: null }).eq("id", p.id);
      if (error) throw error;
    } else if (body.action === "tags") {
      const { error } = await admin.from("outreach_prospects").update({ tags: readTags(body.tags) }).eq("id", p.id);
      if (error) throw error;
    } else return problem("Choose what to do.");
    return { saved: true };
  });
