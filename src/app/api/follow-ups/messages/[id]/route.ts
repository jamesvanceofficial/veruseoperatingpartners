import { approveMessage } from "@/modules/followups/data";
import { followUpRoute, type Context } from "@/modules/followups/route";

/** "Send this", with the words as staff left them. */
export const PATCH = (request: Request, context: Context) => followUpRoute(request, context, ({ admin, id, userId, body }) => approveMessage(admin, id, userId, { subject: body.subject, body: body.body }));
