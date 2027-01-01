import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { isUuid } from "@/modules/automation/leads";
import { isStep } from "@/modules/opportunities/path";
import { MoveError, moveToStep } from "@/modules/opportunities/stageTransition";

/** Stage 70 — one click on the path bar. Logged with who pressed it. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(request, "staff", "a move on the path", async ({ admin, userId, body }) => {
    const step = body.step;
    if (!isUuid(id) || !isStep(step)) throw new StaffError("Choose a step on the bar.");
    try {
      await moveToStep(admin, id, step, userId);
    } catch (err) {
      if (err instanceof MoveError) throw new StaffError(err.message);
      throw err;
    }
    return { step };
  });
}
