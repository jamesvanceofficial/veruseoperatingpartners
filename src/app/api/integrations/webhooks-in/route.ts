import { newToken } from "@/modules/automation/email";
import { audit } from "@/modules/integrations/audit";
import { isPurpose, PURPOSES } from "@/modules/integrations/mapping";
import { asAdmin, field, problem } from "@/modules/integrations/route";
import { last4, seal } from "@/modules/integrations/secretBox";
import { newWebhookSecret } from "@/modules/integrations/signing";

/** Makes an inbound address. Its secret is in this one answer and never shown again. */
export const POST = (request: Request) =>
  asAdmin(request, "inbound webhook save", async ({ admin, actor, body }) => {
    const name = field(body, "name", 80);
    if (!name) return problem("Give it a name.");
    if (!isPurpose(body.purpose)) return problem("Choose what it is for.");
    const secret = newWebhookSecret();
    const { data, error } = await admin.from("inbound_webhooks").insert({ name, purpose: body.purpose, address_token: newToken(), secret_ciphertext: seal("webhook-in", secret), secret_last4: last4(secret) }).select("id").single();
    if (error) throw error;
    await audit(admin, actor, "Added a webhook in", name, PURPOSES[body.purpose]);
    return { id: data.id, secret };
  });
