import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { isUuid } from "@/modules/automation/leads";
import { saveNotes, writeAgain } from "@/modules/calls/calls";

export const PATCH = async (request: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  return handle(request, "staff", "change a call", async ({ admin, body }) => {
    if (!isUuid(id)) throw new StaffError("That call is no longer there. Reload the page.");
    if (body.action === "write") await writeAgain(admin, id);
    else await saveNotes(admin, id, body.notes);
    return {};
  });
};
