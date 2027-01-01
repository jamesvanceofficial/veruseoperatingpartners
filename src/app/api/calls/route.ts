import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { isUuid } from "@/modules/automation/leads";
import { startCall } from "@/modules/calls/calls";

/** Stage 70 — rings the owner's phone, then the business. */
export const POST = (request: Request) =>
  handle(request, "staff", "start a call", async ({ admin, userId, body }) => {
    if (!isUuid(body.orgId)) throw new StaffError("Choose a business to call.");
    await startCall(admin, body.orgId, userId);
    return { message: "Your phone is ringing. Pick up and press any key to be connected." };
  });
