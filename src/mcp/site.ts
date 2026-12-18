import { readRequestBody } from "@modelcontextprotocol/server";
import { handleRequest, bodyLimit } from "./web.ts";

const plainMethods = new Set(["server/discover", "tools/list", "tools/call", "resources/list", "resources/read", "ping"]);
const protocol = "2026-07-28";
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Some private Site clients POST plain JSON-RPC. Adapt only this bounded subset
 * to the SDK's per-request transport. Never overwrite client-supplied protocol
 * metadata, silently downgrade a version, or forward Site identity headers. */
async function fetchSite(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  if (url.pathname !== "/mcp" || request.method !== "POST" ||
      headers.has("mcp-protocol-version") || headers.has("mcp-method") || headers.has("mcp-name") ||
      headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !== "application/json") {
    return handleRequest(request);
  }
  if (headers.has("origin") && headers.get("origin") !== url.origin) return new Response(null, { status: 403 });
  const body = await readRequestBody(request.clone(), bodyLimit);
  if (body.tooLarge) return new Response(null, { status: 413 });
  let message: unknown;
  try { message = JSON.parse(body.text); }
  catch { return new Response(null, { status: 400 }); }
  if (!object(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string" ||
      !plainMethods.has(message.method)) return handleRequest(request);
  const params = message.params ?? {};
  if (!object(params) || (params._meta !== undefined && !object(params._meta))) return new Response(null, { status: 400 });
  const meta = params._meta ?? {};
  if ("io.modelcontextprotocol/protocolVersion" in meta) return handleRequest(request);
  const transport = new Headers({
    "content-type": "application/json", "accept": "application/json, text/event-stream",
    "mcp-method": message.method, "mcp-protocol-version": protocol,
  });
  const name = message.method === "tools/call" ? params.name : message.method === "resources/read" ? params.uri : undefined;
  if (name !== undefined) {
    if (typeof name !== "string" || !/^[!-~]{1,256}$/.test(name)) return new Response(null, { status: 400 });
    transport.set("mcp-name", name);
  }
  const adapted = { ...message, params: { ...params, _meta: {
    "io.modelcontextprotocol/clientInfo": { name: "site-adapter", version: __VERSION__ },
    "io.modelcontextprotocol/clientCapabilities": {}, ...meta, "io.modelcontextprotocol/protocolVersion": protocol,
  } } };
  return handleRequest(new Request(url, { method: "POST", headers: transport, body: JSON.stringify(adapted) }));
}
export default { fetch: fetchSite };
