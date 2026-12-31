import { handle } from "@/modules/assistant/route";
import { handBack, markRead, reply, StaffError, takeOver } from "@/modules/assistant/staff";

type Ctx = { params: Promise<{ id: string }> };

/** Take over, hand back, or mark as read. */
export const PATCH = async (request: Request, { params }: Ctx) => {
  const { id } = await params;
  return handle(request, "staff", "conversation change", async ({ admin, userId, body }) => {
    if (body.action === "take_over") await takeOver(admin, id, userId);
    else if (body.action === "hand_back") await handBack(admin, id);
    else if (body.action === "read") await markRead(admin, id);
    else throw new StaffError("Choose what to do.");
    return { done: true };
  });
};

/** The owner's own reply, on the same channel. */
export const POST = async (request: Request, { params }: Ctx) => {
  const { id } = await params;
  return handle(request, "staff", "reply", async ({ admin, body }) => ({ message: await reply(admin, id, typeof body.text === "string" ? body.text : "") }));
};
