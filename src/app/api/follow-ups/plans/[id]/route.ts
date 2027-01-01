import { addStep, changePlan } from "@/modules/followups/data";
import { followUpRoute, stepFrom, type Context } from "@/modules/followups/route";

/** Turn a plan on or off, or choose how it sends. */
export const PATCH = (request: Request, context: Context) => followUpRoute(request, context, ({ admin, id, body }) => changePlan(admin, id, { on: body.on as boolean | undefined, send_mode: body.send_mode }));
/** Add a step to it. */
export const POST = (request: Request, context: Context) => followUpRoute(request, context, ({ admin, id, body }) => addStep(admin, id, stepFrom(body)));
