import { isUuid } from "@/modules/automation/leads";
import { enroll, previewEnroll } from "@/modules/outreach/campaigns";
import { handle, problem } from "@/modules/outreach/route";

/** Stage 64 — puts everyone on a list in the campaign. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "staff", "adding a list", async ({ admin, body }) => {
    const { id } = await params;
    if (!isUuid(id) || !isUuid(body.list)) return problem("Choose a list.");
    return body.preview ? previewEnroll(admin, id, { listId: body.list }) : enroll(admin, id, { listId: body.list });
  });
