import { ConnectionError, connectionName, createAiConnection, makeKey } from "@/modules/integrations/ai/connections";
import { audit } from "@/modules/integrations/audit";
import { asAdmin, problem } from "@/modules/integrations/route";

/** Stage 76 — makes an AI connection with its first key, which is in this one answer and never shown again. */
export const POST = (request: Request) =>
  asAdmin(request, "AI connection", async ({ admin, actor, body }) => {
    const name = connectionName(body.name);
    try {
      const id = await createAiConnection(admin, name, actor.id);
      const secret = await makeKey(admin, { id, name }, actor.id);
      await audit(admin, actor, "Made an AI connection", name);
      return { id, secret };
    } catch (err) {
      if (err instanceof ConnectionError) return problem(err.message);
      throw err;
    }
  });
