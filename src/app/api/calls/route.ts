import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { isUuid } from "@/modules/automation/leads";
import { callProspect } from "@/modules/callScript/cold";
import { startCall } from "@/modules/calls/calls";

const RINGING = "Your phone is ringing. Pick up and press any key to be connected.";

/** Stage 70 — rings the owner's phone, then the business, or somebody on a list (Stage 77). */
export const POST = (request: Request) =>
  handle(request, "staff", "start a call", async ({ admin, userId, body }) => {
    if (isUuid(body.prospectId)) {
      await callProspect(admin, body.prospectId, isUuid(body.listId) ? body.listId : null, userId);
      return { message: RINGING };
    }
    if (!isUuid(body.orgId)) throw new StaffError("Choose a business to call.");
    await startCall(admin, body.orgId, userId);
    return { message: RINGING };
  });
