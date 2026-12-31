import { audit } from "@/modules/integrations/audit";
import { readConnection, saveConnection } from "@/modules/integrations/connections";
import { asAdmin, GONE, problem } from "@/modules/integrations/route";
import { isUuid } from "@/modules/automation/leads";

type Context = { params: Promise<{ id: string }> };

/** Changes one. A blank secret keeps the one on file, unless the address moved: a saved secret is never sent somewhere new without being typed again. */
export const PATCH = (request: Request, { params }: Context) =>
  asAdmin(request, "connection change", async ({ admin, actor, body }) => {
    const { id } = await params;
    const { data: now, error } = isUuid(id) ? await admin.from("integration_connections").select("kind, base_url, secret_ciphertext").eq("id", id).in("kind", ["custom", "mcp"]).maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!now) return problem(GONE, 404);
    const input = readConnection(body, now.kind as "custom" | "mcp", Boolean(now.secret_ciphertext));
    if (typeof input === "string") return problem(input);
    if (!input.secret && now.secret_ciphertext && new URL(input.base_url).host !== new URL(now.base_url as string).host) return problem("The address changed, so enter the secret again.");
    await saveConnection(admin, now.kind as "custom" | "mcp", id, input);
    await audit(admin, actor, "Changed", input.name, input.secret ? "With a new secret" : null);
    return { id };
  });

export const DELETE = (request: Request, { params }: Context) =>
  asAdmin(request, "connection removal", async ({ admin, actor }) => {
    const { id } = await params;
    const { data, error } = isUuid(id) ? await admin.from("integration_connections").delete().eq("id", id).in("kind", ["custom", "mcp"]).select("name").maybeSingle() : { data: null, error: null };
    if (error) throw error;
    if (!data) return problem(GONE, 404);
    await audit(admin, actor, "Removed", data.name as string);
    return { removed: true };
  });
