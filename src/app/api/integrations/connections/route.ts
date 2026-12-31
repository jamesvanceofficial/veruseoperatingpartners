import { audit } from "@/modules/integrations/audit";
import { readConnection, saveConnection } from "@/modules/integrations/connections";
import { asAdmin, problem } from "@/modules/integrations/route";

/** Adds a custom connection or an outside MCP server. */
export const POST = (request: Request) =>
  asAdmin(request, "connection save", async ({ admin, actor, body }) => {
    const kind = body.kind === "mcp" ? "mcp" : "custom";
    const input = readConnection(body, kind, false);
    if (typeof input === "string") return problem(input);
    const id = await saveConnection(admin, kind, null, input);
    await audit(admin, actor, "Added", input.name, kind === "mcp" ? "MCP server" : "Connection");
    return { id };
  });
