import { createApiKey, isPermission, PERMISSIONS } from "@/modules/integrations/apiKeys";
import { audit } from "@/modules/integrations/audit";
import { asAdmin, field, problem } from "@/modules/integrations/route";

/** Makes a key. It is in this one answer and never shown again. */
export const POST = (request: Request) =>
  asAdmin(request, "API key", async ({ admin, actor, body }) => {
    const name = field(body, "name", 80);
    const permissions = Array.isArray(body.permissions) ? [...new Set(body.permissions.filter(isPermission))] : [];
    if (!name) return problem("Give the key a name.");
    if (!permissions.length) return problem("Choose what the key may do.");
    const { id, key } = await createApiKey(admin, name, permissions, actor.id);
    await audit(admin, actor, "Made an API key", name, permissions.map((p) => PERMISSIONS[p]).join(", "));
    return { id, secret: key };
  });
