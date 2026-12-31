import { isUuid } from "@/modules/automation/leads";
import { enroll } from "@/modules/outreach/campaigns";
import { findOrMakeList } from "@/modules/outreach/importer";
import { handle, problem } from "@/modules/outreach/route";
import { readTags } from "@/modules/outreach/rules";

/** Stage 64 — one thing done to the prospects ticked on the list: add to a campaign, add a tag, or move to a list. */
export const POST = (request: Request) =>
  handle(request, "staff", "prospects change", async ({ admin, body }) => {
    const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(isUuid))].slice(0, 200) : [];
    if (!ids.length) return problem("Tick at least one prospect.");
    if (body.action === "campaign") return isUuid(body.campaign) ? enroll(admin, body.campaign, { prospectIds: ids }) : problem("Choose a campaign.");
    if (body.action === "tag") {
      const add = readTags(body.tag);
      if (!add.length) return problem("Write the tag.");
      const { data, error } = await admin.from("outreach_prospects").select("id, tags").in("id", ids);
      if (error) throw error;
      for (const p of data ?? []) {
        const { error: saveError } = await admin.from("outreach_prospects").update({ tags: readTags([...(p.tags as string[]), ...add]) }).eq("id", p.id);
        if (saveError) throw saveError;
      }
      return { changed: data?.length ?? 0 };
    }
    const list = typeof body.list === "string" ? body.list.trim() : "";
    if (body.action !== "list" || !list) return problem("Write the name of the list.");
    const { error } = await admin.from("outreach_prospects").update({ list_id: await findOrMakeList(admin, list) }).in("id", ids);
    if (error) throw error;
    return { changed: ids.length };
  });
