import { isUuid } from "@/modules/automation/leads";
import { enroll, previewEnroll } from "@/modules/outreach/campaigns";
import { markReviewed, mergeLists, removeFromList, renameList, setArchived } from "@/modules/outreach/lists";
import { handle, problem } from "@/modules/outreach/route";

/** Stage 76 — the buttons on a list's page. None of them sends anything. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "staff", "list change", async ({ admin, body }) => {
    const { id } = await params;
    if (!isUuid(id)) return problem("That list is no longer there. Reload the page.", 404);
    switch (body.action) {
      case "reviewed":
        await markReviewed(admin, id, typeof body.seen === "string" && !Number.isNaN(Date.parse(body.seen)) ? body.seen : null);
        return { saved: true };
      case "archive":
      case "restore":
        await setArchived(admin, id, body.action === "archive");
        return { saved: true };
      case "rename":
        await renameList(admin, id, { name: typeof body.name === "string" ? body.name : "", builtFor: typeof body.built_for === "string" ? body.built_for : "" });
        return { saved: true };
      case "remove": {
        const ids = Array.isArray(body.ids) ? [...new Set(body.ids.filter(isUuid))] : [];
        return ids.length ? { removed: await removeFromList(admin, id, ids) } : problem("Tick at least one person.");
      }
      case "merge":
        return isUuid(body.into) ? mergeLists(admin, id, body.into) : problem("Choose the list to merge it into.");
      case "attach":
        return isUuid(body.campaign) ? (body.preview ? previewEnroll : enroll)(admin, body.campaign, { listId: id }) : problem("Choose a campaign.");
      default:
        return problem("Choose what to do.");
    }
  });
