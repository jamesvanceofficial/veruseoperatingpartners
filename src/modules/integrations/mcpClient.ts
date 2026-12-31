// Server-only. Asks an outside MCP server which tools it has. Used only by
// the Test button: nothing in COMPASS calls these servers by itself.
// The current protocol (2026-07-28) first, then the older handshake.
import type { Sender } from "./outbound";

const MODERN = "2026-07-28";
const LEGACY = "2025-11-25";
const CLIENT = { name: "verus-compass", version: "1.0.0" };

type Rpc = { result?: { tools?: { name?: unknown; description?: unknown }[]; nextCursor?: string; protocolVersion?: string }; error?: { code?: number; message?: string } };

/** An answer comes as plain JSON or as an event stream holding it. */
export function readRpc(body: string, contentType: string, id: number): Rpc | null {
  const parse = (s: string) => {
    try {
      return JSON.parse(s) as Rpc & { id?: unknown };
    } catch {
      return null;
    }
  };
  if (!contentType.includes("text/event-stream")) return parse(body);
  for (const event of body.split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
    const message = data ? parse(data) : null;
    if (message?.id === id) return message;
  }
  return null;
}

export async function listOutsideTools(url: string, auth: Record<string, string>, send: Sender): Promise<string[]> {
  let id = 0;
  let session: Record<string, string> = {};
  const rpc = async (method: string, params: Record<string, unknown>, headers: Record<string, string>) => {
    const mine = ++id;
    const res = await send(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...auth, ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: mine, method, params }), timeoutMs: 20_000 });
    if (res.status === 401 || res.status === 403) throw new Error("It refused the token.");
    return { res, rpc: readRpc(res.body, res.headers["content-type"] ?? "", mine) };
  };
  const pages = async (ask: (cursor?: string) => Promise<Rpc | null>): Promise<string[] | null> => {
    const names: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 20; page++) {
      const answer = await ask(cursor);
      if (!Array.isArray(answer?.result?.tools)) return null;
      names.push(...answer.result.tools.map((t) => String(t.name ?? "").slice(0, 100)).filter(Boolean));
      cursor = answer.result.nextCursor;
      if (!cursor) break;
    }
    return names;
  };

  const meta = { "io.modelcontextprotocol/protocolVersion": MODERN, "io.modelcontextprotocol/clientInfo": CLIENT, "io.modelcontextprotocol/clientCapabilities": {} };
  const modern = await pages(async (cursor) => (await rpc("tools/list", { ...(cursor ? { cursor } : {}), _meta: meta }, { "MCP-Protocol-Version": MODERN, "Mcp-Method": "tools/list" })).rpc);
  if (modern) return modern;

  const hello = await rpc("initialize", { protocolVersion: LEGACY, capabilities: {}, clientInfo: CLIENT }, {});
  if (!hello.rpc?.result) throw new Error(hello.rpc?.error?.message ? `It answered: ${hello.rpc.error.message.slice(0, 150)}` : `It didn't answer like an MCP server (${hello.res.status}).`);
  session = { "MCP-Protocol-Version": hello.rpc.result.protocolVersion ?? LEGACY, ...(hello.res.headers["mcp-session-id"] ? { "Mcp-Session-Id": hello.res.headers["mcp-session-id"] } : {}) };
  await send(url, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...auth, ...session }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  const legacy = await pages(async (cursor) => (await rpc("tools/list", cursor ? { cursor } : {}, session)).rpc);
  if (!legacy) throw new Error("It didn't return a list of tools.");
  return legacy;
}
