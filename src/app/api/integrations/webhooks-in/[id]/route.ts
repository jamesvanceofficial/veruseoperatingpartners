import { audit } from "@/modules/integrations/audit";
import { cleanFieldMapping, type Purpose } from "@/modules/integrations/mapping";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";
import { last4, seal } from "@/modules/integrations/secretBox";
import { newWebhookSecret } from "@/modules/integrations/signing";
import { isUuid } from "@/modules/automation/leads";

type Context = { params: Promise<{ id: string }> };

/** The field mapping, on or off, or a new secret. */
export const PATCH = (request: Request, { params }: Context) =>
  asAdmin(request, "inbound webhook change", async ({ admin, actor, body }) => {
    const { id } = await params;
    const { data: now, error } = isUuid(id) ? await admin.from("inbound_webhooks").select("name, purpose").eq("id", id).maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!now) return problem(GONE, 404);
    const secret = body.new_secret === true ? newWebhookSecret() : null;
    const [change, action] = secret
      ? [{ secret_ciphertext: seal("webhook-in", secret), secret_last4: last4(secret) }, "Made a new secret for a webhook in"]
      : typeof body.active === "boolean"
        ? [{ active: body.active }, body.active ? "Switched on a webhook in" : "Switched off a webhook in"]
        : [{ mapping: cleanFieldMapping(body.mapping, now.purpose as Purpose) }, "Changed the fields of a webhook in"];
    const { error: saveError } = await admin.from("inbound_webhooks").update(change).eq("id", id);
    if (saveError) throw saveError;
    await audit(admin, actor, action, now.name as string);
    return { id, secret };
  });

/** Its log goes with it. What it added to COMPASS stays. */
export const DELETE = (request: Request, { params }: Context) =>
  asAdmin(request, "inbound webhook removal", async ({ admin, actor }) => {
    const { id } = await params;
    const { data, error } = isUuid(id) ? await admin.from("inbound_webhooks").delete().eq("id", id).select("name").maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!data) return problem(GONE, 404);
    await audit(admin, actor, "Removed a webhook in", data.name as string);
    return { removed: true };
  });
