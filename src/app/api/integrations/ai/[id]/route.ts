import { isUuid } from "@/modules/automation/leads";
import { changeAiConnection, ConnectionError, getAiConnection, LIMITS, readChange } from "@/modules/integrations/ai/connections";
import { audit } from "@/modules/integrations/audit";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";

/** On or off, the limits, warm leads and the name. Each counts from the next call. */
export const PATCH = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  asAdmin(request, "AI connection change", async ({ admin, actor, body }) => {
    const { id } = await params;
    const c = isUuid(id) ? await getAiConnection(admin, id) : null;
    if (!c) return problem(GONE, 404);
    const to = readChange(body);
    if (typeof to === "string") return problem(to);
    try {
      await changeAiConnection(admin, id, to);
    } catch (err) {
      if (err instanceof ConnectionError) return problem(err.message);
      throw err;
    }
    const said = [to.active === undefined ? null : to.active ? "Switched on" : "Switched off", to.warm_leads === undefined ? null : to.warm_leads ? "May add warm leads" : "May not add warm leads", to.per_minute === undefined ? null : `${LIMITS.per_minute.label}: ${to.per_minute}`, to.per_day === undefined ? null : `${LIMITS.per_day.label}: ${to.per_day}`, to.name === undefined || to.name === c.name ? null : `Renamed to ${to.name}`];
    await audit(admin, actor, "Changed an AI connection", c.name, said.filter(Boolean).join(", "));
    return { saved: true };
  });
