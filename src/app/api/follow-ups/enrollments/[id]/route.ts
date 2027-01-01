import { isUuid } from "@/modules/automation/leads";
import { FollowUpError, pauseLead, skipStep } from "@/modules/followups/data";
import { followUpRoute, type Context } from "@/modules/followups/route";

/** One lead's plan: pause it, go on with it, or skip a step. */
export const PATCH = (request: Request, context: Context) =>
  followUpRoute(request, context, async ({ admin, id, body }) => {
    if (body.action === "skip") {
      if (!isUuid(body.stepId)) throw new FollowUpError("That step is no longer there. Reload the page.");
      return skipStep(admin, id, body.stepId);
    }
    if (body.action !== "pause" && body.action !== "resume") throw new FollowUpError("That button isn't known. Reload the page.");
    return pauseLead(admin, id, body.action === "pause");
  });
