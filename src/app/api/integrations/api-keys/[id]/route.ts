import { revokeApiKey } from "@/modules/integrations/apiKeys";
import { audit } from "@/modules/integrations/audit";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";
import { isUuid } from "@/modules/automation/leads";

/** Revokes a key for good. It stays on the list, so the history is complete. */
export const DELETE = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  asAdmin(request, "key revoke", async ({ admin, actor }) => {
    const { id } = await params;
    const name = isUuid(id) ? await revokeApiKey(admin, id) : null;
    if (name === null) return problem(GONE, 404);
    await audit(admin, actor, "Revoked an API key", name);
    return { revoked: true };
  });
