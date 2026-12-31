import { audit } from "@/modules/integrations/audit";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";
import { sendTestEvent } from "@/modules/integrations/webhooksOut";
import { isUuid } from "@/modules/automation/leads";

export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  asAdmin(request, "webhook test", async ({ admin, actor }) => {
    const { id } = await params;
    const { data, error } = isUuid(id) ? await admin.from("webhook_endpoints").select("name").eq("id", id).maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!data) return problem(GONE, 404);
    const result = await sendTestEvent(admin, id);
    await audit(admin, actor, "Sent a test event", data.name as string, result.message);
    return result;
  });
