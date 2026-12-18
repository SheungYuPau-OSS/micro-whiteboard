import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { createServer } from "./server.ts";

// stdout belongs to the protocol. Do not log requests, headers, or user messages.
serveStdio(createServer, { onerror: () => {} });
