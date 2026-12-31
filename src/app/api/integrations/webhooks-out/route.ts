import { audit } from "@/modules/integrations/audit";
import { isWebhookEvent } from "@/modules/integrations/events";
import { addressProblem } from "@/modules/integrations/outbound";
import { asAdmin, field, problem } from "@/modules/integrations/route";
import { last4, seal } from "@/modules/integrations/secretBox";
import { newWebhookSecret } from "@/modules/integrations/signing";

/** Adds a destination. Its signing secret is in this one answer and never shown again. */
export const POST = (request: Request) =>
  asAdmin(request, "webhook save", async ({ admin, actor, body }) => {
    const [name, url] = [field(body, "name", 80), field(body, "url", 1001)];
    const events = Array.isArray(body.events) ? [...new Set(body.events.filter(isWebhookEvent))] : [];
    const wrong = !name ? "Give it a name." : (addressProblem(url) ?? (events.length ? null : "Choose at least one event."));
    if (wrong) return problem(wrong);
    const secret = newWebhookSecret();
    const { data, error } = await admin.from("webhook_endpoints").insert({ name, url, events, secret_ciphertext: seal("webhook-out", secret), secret_last4: last4(secret) }).select("id").single();
    if (error) throw error;
    await audit(admin, actor, "Added a webhook out", name, new URL(url).host);
    return { id: data.id, secret };
  });
