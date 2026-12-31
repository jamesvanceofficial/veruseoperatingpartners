import { audit } from "@/modules/integrations/audit";
import { testConnection } from "@/modules/integrations/connections";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";
import { isUuid } from "@/modules/automation/leads";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  asAdmin(request, "connection test", async ({ admin, actor }) => {
    const { id } = await params;
    const result = isUuid(id) ? await testConnection(admin, id) : null;
    if (!result) return problem(GONE, 404);
    await audit(admin, actor, "Tested", result.name, result.message);
    return { ok: result.ok, message: result.message, tools: result.tools ?? null };
  });
