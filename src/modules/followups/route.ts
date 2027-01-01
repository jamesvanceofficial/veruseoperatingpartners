import type { SupabaseClient } from "@supabase/supabase-js";
import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { isUuid } from "@/modules/automation/leads";
import { FollowUpError } from "@/modules/followups/data";
import { parseStep } from "@/modules/followups/rules";

export type Context = { params: Promise<{ id: string }> };

/** The frame of every follow-up route: staff only, and a problem comes back as a sentence. */
export async function followUpRoute(request: Request, context: Context, run: (c: { admin: SupabaseClient; id: string; userId: string; body: Record<string, unknown> }) => Promise<void>) {
  const { id } = await context.params;
  return handle(request, "staff", "a follow-up", async ({ admin, userId, body }) => {
    if (!isUuid(id)) throw new StaffError("That is no longer there. Reload the page.");
    try {
      await run({ admin, id, userId, body });
    } catch (err) {
      if (err instanceof FollowUpError) throw new StaffError(err.message);
      throw err;
    }
    return {};
  });
}

export function stepFrom(body: Record<string, unknown>) {
  const step = parseStep(body);
  if (!step.ok) throw new FollowUpError(step.error);
  return step.value;
}
