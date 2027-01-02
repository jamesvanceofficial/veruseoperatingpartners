// Server-only. COMPASS as an MCP server: the 2026-07-28 protocol (stateless,
// one POST per request), and the older handshake for clients that still use it.
// Every request carries an API key; there are no sessions.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ApiCaller } from "./apiKeys";
import { AI_INSTRUCTIONS, callOperation, operationsFor, refuseUnknown } from "./ai/call";
import { inputSchema, type Operation } from "./operations";
import { RecordError } from "./records";

export const MODERN = "2026-07-28";
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const PREFIX = "io.modelcontextprotocol/";
const SERVER = { name: "verus-compass", title: "VERUS COMPASS", version: "1.0.0" };
const INSTRUCTIONS = "COMPASS is the CRM of VERUS Operating Partners. Read companies, contacts, leads, the pipeline, proposals, meetings, tasks and figures. With write permission, add or change prospects, leads, notes and tasks, and move businesses between stages. Nothing here sends email, starts a campaign, changes payments or ads, or deletes records.";

export type McpAnswer = { status: number; body: unknown | null };
type Rpc = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

const fail = (status: number, id: unknown, code: number, message: string, data?: unknown): McpAnswer => ({ status, body: { jsonrpc: "2.0", id: typeof id === "string" || typeof id === "number" ? id : null, error: { code, message, ...(data === undefined ? {} : { data }) } } });
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Header values with characters a header can't carry arrive as =?base64?...?= */
function headerText(value: string | null): string | null {
  const encoded = value?.match(/^=\?base64\?([A-Za-z0-9+/=]*)\?=$/)?.[1];
  return encoded === undefined ? value : Buffer.from(encoded, "base64").toString("utf8");
}

export const toolOf = (op: Operation) => ({
  name: op.name,
  title: op.title,
  description: op.description,
  inputSchema: inputSchema(op),
  annotations: { readOnlyHint: op.method === "GET", destructiveHint: false, idempotentHint: op.method !== "POST", openWorldHint: false },
});

/** Another website's page may not use a visitor's browser to call this. Apps and servers send no Origin. */
export function originAllowed(headers: Headers, own: string): boolean {
  const origin = headers.get("origin");
  return !origin || origin === own;
}

export async function handleMcp(admin: SupabaseClient, caller: ApiCaller, headers: Headers, rawBody: string): Promise<McpAnswer> {
  let message: Rpc;
  try {
    message = JSON.parse(rawBody) as Rpc;
  } catch {
    return fail(400, null, -32700, "Parse error");
  }
  if (!isObject(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") return fail(400, isObject(message) ? message.id : null, -32600, "Invalid request");
  // A notification: nothing to answer.
  if (message.id === undefined) return { status: 202, body: null };
  if (typeof message.id !== "string" && !Number.isInteger(message.id)) return fail(400, null, -32600, "Invalid request");
  const { id, method } = message as { id: string | number; method: string };
  const params = message.params === undefined ? {} : message.params;
  if (!isObject(params)) return fail(400, id, -32602, "Invalid params");

  const meta = isObject(params._meta) ? params._meta : {};
  const asked = meta[`${PREFIX}protocolVersion`];
  const header = headers.get("mcp-protocol-version");
  // The older protocol says its version in the handshake, and afterwards only in the header.
  const legacy = asked === undefined && (method === "initialize" || header === null || LEGACY.includes(header));

  if (!legacy) {
    const supported = { supported: [MODERN], requested: String(asked ?? header) };
    if (header !== null && asked !== undefined && header !== asked) return fail(400, id, -32020, "The MCP-Protocol-Version header and the request don't agree");
    if ((asked ?? header) !== MODERN) return fail(400, id, -32022, "Unsupported protocol version", supported);
    if (asked === undefined || !isObject(meta[`${PREFIX}clientCapabilities`])) return fail(400, id, -32602, `Invalid params: _meta needs ${PREFIX}protocolVersion and ${PREFIX}clientCapabilities`);
    if (header === null) return fail(400, id, -32020, "The MCP-Protocol-Version header is missing");
    if (headers.get("mcp-method") !== method) return fail(400, id, -32020, "The Mcp-Method header is missing or doesn't match the request");
    if (method === "tools/call" && headerText(headers.get("mcp-name")) !== params.name) return fail(400, id, -32020, "The Mcp-Name header is missing or doesn't match the request");
  }
  const ok = (result: Record<string, unknown>): McpAnswer => ({ status: 200, body: { jsonrpc: "2.0", id, result: legacy ? result : { resultType: "complete", ...result } } });
  const cached = legacy ? {} : { ttlMs: 300_000, cacheScope: "private" };

  const instructions = caller.ai ? AI_INSTRUCTIONS : INSTRUCTIONS;
  if (legacy && method === "initialize") return ok({ protocolVersion: LEGACY.includes(params.protocolVersion as string) ? params.protocolVersion : LEGACY[0], capabilities: { tools: {} }, serverInfo: SERVER, instructions });
  if (legacy && method === "ping") return ok({});
  if (!legacy && method === "server/discover") return ok({ supportedVersions: [MODERN], capabilities: { tools: {} }, _meta: { [`${PREFIX}serverInfo`]: SERVER }, instructions, ...cached });
  // Only what this key may do.
  const mine = operationsFor(caller);
  if (method === "tools/list") return params.cursor === undefined ? ok({ tools: mine.map(toolOf), ...cached }) : fail(legacy ? 200 : 400, id, -32602, "Invalid cursor");
  if (method === "tools/call") {
    const op = mine.find((o) => o.name === params.name);
    if (!op && caller.ai) return ok({ content: [{ type: "text", text: await refuseUnknown(admin, caller.ai, "mcp", String(params.name)) }], isError: true });
    if (!op) return fail(legacy ? 200 : 400, id, -32602, `Unknown tool: ${String(params.name).slice(0, 80)}`);
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isObject(args)) return fail(legacy ? 200 : 400, id, -32602, "Invalid params: arguments has to be an object");
    try {
      const result = await callOperation(admin, op, caller, args, "mcp");
      return ok({ content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false });
    } catch (err) {
      if (!(err instanceof RecordError)) console.error(`[integrations] MCP tool ${op.name} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
      return ok({ content: [{ type: "text", text: err instanceof RecordError ? err.message : "Something went wrong in COMPASS. Try again." }], isError: true });
    }
  }
  return fail(legacy ? 200 : 404, id, -32601, "Method not found");
}
