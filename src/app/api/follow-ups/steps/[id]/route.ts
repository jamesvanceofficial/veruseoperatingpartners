import { changeStep, removeStep } from "@/modules/followups/data";
import { followUpRoute, stepFrom, type Context } from "@/modules/followups/route";

export const PATCH = (request: Request, context: Context) => followUpRoute(request, context, ({ admin, id, body }) => changeStep(admin, id, stepFrom(body)));
export const DELETE = (request: Request, context: Context) => followUpRoute(request, context, ({ admin, id }) => removeStep(admin, id));
