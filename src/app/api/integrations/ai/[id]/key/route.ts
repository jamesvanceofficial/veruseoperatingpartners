import { isUuid } from "@/modules/automation/leads";
import { getAiConnection, makeKey } from "@/modules/integrations/ai/connections";
import { audit } from "@/modules/integrations/audit";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";

/** A new key, in this one answer and never shown again. The old one stops working at once. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  asAdmin(request, "AI key", async ({ admin, actor }) => {
    const { id } = await params;
    const c = isUuid(id) ? await getAiConnection(admin, id) : null;
    if (!c) return problem(GONE, 404);
    const secret = await makeKey(admin, c, actor.id);
    await audit(admin, actor, "Made a new key for an AI connection", c.name, c.key ? "The old key stopped working" : undefined);
    return { secret };
  });
