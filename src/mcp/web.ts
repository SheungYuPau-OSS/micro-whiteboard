import { createMcpHandler } from "@modelcontextprotocol/server";
import { createServer } from "./server.ts";

export const bodyLimit = 32 * 1024;
const handler = createMcpHandler(createServer, {
  responseMode: "json", legacy: "stateless", maxRequestBodySize: bodyLimit, logger: {},
  maxSubscriptions: 0, onerror: () => {},
});

const headers = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "microphone=(), camera=(), geolocation=()",
  "X-Content-Type-Options": "nosniff",
};
export async function handleRequest(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.search) return new Response(null, { status: 400 });
  if (url.pathname === "/" && (request.method === "GET" || request.method === "HEAD")) {
    return new Response(request.method === "GET" ? __DEMO_HTML__ : null, { headers });
  }
  if (url.pathname !== "/mcp") return new Response(null, { status: 404 });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== url.origin) return new Response(null, { status: 403 });
  return handler.fetch(request);
}
// A private host must control access upstream. No account headers or storage required.
export default { fetch: handleRequest };
