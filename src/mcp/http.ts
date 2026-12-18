import { createServer } from "node:http";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { bodyLimit, handleRequest } from "./web.ts";

const port = Number(process.env.PORT ?? 8787);
if (!Number.isSafeInteger(port) || port < 0 || port > 65535) throw new Error("Invalid PORT");
const serve = toNodeHandler({ fetch: handleRequest }, { maxRequestBodySize: bodyLimit });
const server = createServer({ requestTimeout: 10000, headersTimeout: 8000 }, async (request, response) => {
  const local = request.socket.localPort;
  if (![ "127.0.0.1:" + local, "localhost:" + local ].includes(request.headers.host ?? "")) {
    response.writeHead(403).end();
    return;
  }
  if (!["/", "/mcp"].includes(request.url ?? "")) {
    response.writeHead(404).end();
    return;
  }
  await serve(Object.assign(request, { method: request.method ?? "GET", url: request.url ?? "/" }), response);
});
server.listen(port, "127.0.0.1", () => {
  const address = server.address();
  if (address && typeof address === "object") console.log("http://127.0.0.1:" + address.port + "/");
});
