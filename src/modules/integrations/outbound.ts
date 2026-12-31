// Server-only. The one way COMPASS calls an address someone typed into the
// Integrations screen: https to the public internet only, never this server
// or its private network, no redirects, a time limit and a size limit.
import { lookup as dnsLookup } from "node:dns";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

const PRIVATE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8], ["64:ff9b::", 96]] as const) PRIVATE.addSubnet(net, bits, "ipv6");

export function isPrivateAddress(ip: string): boolean {
  const mapped = ip.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (mapped) return isPrivateAddress(mapped);
  const family = isIP(ip);
  if (!family) return true;
  if (family === 6 && ip.toLowerCase().startsWith("::ffff:")) return true;
  return PRIVATE.check(ip, family === 6 ? "ipv6" : "ipv4");
}

/** What is wrong with an address someone wants COMPASS to call, or null. */
export function addressProblem(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return "Enter the full web address, starting with https://.";
  }
  if (url.protocol !== "https:") return "The address has to start with https://.";
  if (url.username || url.password) return "Leave the sign-in out of the address. It has its own field.";
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (isIP(host) ? isPrivateAddress(host) : !host.includes(".") || /\.(local|internal|localhost|lan)$/i.test(host)) return "That address is inside a private network. Use a public one.";
  if (value.length > 1000) return "That address is too long.";
  return null;
}

export type OutboundResponse = { status: number; headers: Record<string, string>; body: string };
export type OutboundRequest = { method: "GET" | "POST"; headers?: Record<string, string>; body?: string; timeoutMs?: number };
export type Sender = (url: string, req: OutboundRequest) => Promise<OutboundResponse>;

const MAX_BODY = 512 * 1024;

export const callOut: Sender = (address, req) => {
  const problem = addressProblem(address);
  if (problem) return Promise.reject(new Error(problem));
  return new Promise((resolve, reject) => {
    const out = httpsRequest(
      address,
      {
        method: req.method,
        headers: { "User-Agent": "VERUS-COMPASS", ...req.headers, ...(req.body !== undefined ? { "Content-Length": String(Buffer.byteLength(req.body)) } : {}) },
        // Checked at the moment of connecting, so a name can't point somewhere harmless first and inside this network a moment later.
        lookup: (host, options, done) =>
          dnsLookup(host, { ...options, all: true }, (err, found) => {
            if (err) return done(err, "", 4);
            if (!found.length || found.some((a) => isPrivateAddress(a.address))) return done(new Error("That address is inside a private network."), "", 4);
            if (options.all) return (done as unknown as (e: null, a: typeof found) => void)(null, found);
            done(null, found[0].address, found[0].family);
          }),
      },
      (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY) return out.destroy(new Error("The answer was too large."));
          parts.push(chunk);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, String(v)])), body: Buffer.concat(parts).toString("utf8") }));
        res.on("error", reject);
      }
    );
    const timer = setTimeout(() => out.destroy(new Error("No answer in time.")), req.timeoutMs ?? 10_000);
    out.on("close", () => clearTimeout(timer));
    out.on("error", (err: NodeJS.ErrnoException) => reject(err.code === "ENOTFOUND" ? new Error("There is no server at that address.") : err.code === "ECONNREFUSED" ? new Error("The server at that address refused the connection.") : err));
    out.end(req.body);
  });
};
