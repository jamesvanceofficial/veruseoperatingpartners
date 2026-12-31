import { audit } from "@/modules/integrations/audit";
import { isWebhookEvent } from "@/modules/integrations/events";
import { addressProblem } from "@/modules/integrations/outbound";
import { asAdmin, field, GONE, problem } from "@/modules/integrations/route";
import { last4, seal } from "@/modules/integrations/secretBox";
import { newWebhookSecret } from "@/modules/integrations/signing";
import { isUuid } from "@/modules/automation/leads";

type Context = { params: Promise<{ id: string }> };

/** Changes a destination: what it gets, on or off, or a new secret. */
export const PATCH = (request: Request, { params }: Context) =>
  asAdmin(request, "webhook change", async ({ admin, actor, body }) => {
    const { id } = await params;
    if (!isUuid(id)) return problem(GONE, 404);
    const change: Record<string, unknown> = {};
    let secret: string | null = null;
    let action = "Changed a webhook out";
    if (body.new_secret === true) {
      secret = newWebhookSecret();
      Object.assign(change, { secret_ciphertext: seal("webhook-out", secret), secret_last4: last4(secret) });
      action = "Made a new secret for a webhook out";
    } else if (typeof body.active === "boolean") {
      Object.assign(change, body.active ? { active: true, failures_in_row: 0, off_reason: null } : { active: false, off_reason: "Switched off by you." });
      action = body.active ? "Switched on a webhook out" : "Switched off a webhook out";
    } else {
      const [name, url] = [field(body, "name", 80), field(body, "url", 1001)];
      const events = Array.isArray(body.events) ? [...new Set(body.events.filter(isWebhookEvent))] : [];
      const wrong = !name ? "Give it a name." : (addressProblem(url) ?? (events.length ? null : "Choose at least one event."));
      if (wrong) return problem(wrong);
      Object.assign(change, { name, url, events });
    }
    const { data, error } = await admin.from("webhook_endpoints").update(change).eq("id", id).select("name").maybeSingle();
    if (error) throw error;
    if (!data) return problem(GONE, 404);
    await audit(admin, actor, action, data.name as string);
    return { id, secret };
  });

/** Its log goes with it. */
export const DELETE = (request: Request, { params }: Context) =>
  asAdmin(request, "webhook removal", async ({ admin, actor }) => {
    const { id } = await params;
    const { data, error } = isUuid(id) ? await admin.from("webhook_endpoints").delete().eq("id", id).select("name").maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!data) return problem(GONE, 404);
    await audit(admin, actor, "Removed a webhook out", data.name as string);
    return { removed: true };
  });
