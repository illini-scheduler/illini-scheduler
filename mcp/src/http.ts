// The MCP server over Streamable HTTP (#102), for the hosted endpoint the HTTP API serves at /mcp (api/, docs/BACKEND.md).
// Stateless: each request gets its own server and transport, so nothing is kept between requests and any running
// instance can answer. Web standards only (Request, Response), like source.ts, so it runs on Supabase's Deno runtime.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { SeatChecker } from "../../web/lib/seats";
import { createServer } from "./server";
import type { DataSource } from "./source";

/** The tools a parsed JSON-RPC body calls, by name only (never their arguments), for counting use. */
export function toolsCalled(body: unknown): string[] {
  const messages = Array.isArray(body) ? body : [body];
  return messages.flatMap((m) => {
    const msg = m as { method?: unknown; params?: { name?: unknown } } | null;
    return msg?.method === "tools/call" && typeof msg.params?.name === "string" ? [msg.params.name] : [];
  });
}

/**
 * Answers one MCP request (a POST of JSON-RPC messages) with the same tools as the local server. `parsedBody`: the body,
 * already read and parsed by the caller (the API reads it under its own size cap), so the request isn't read again.
 */
export async function handleMcp(request: Request, src: DataSource, version: string, parsedBody?: unknown, seats?: SeatChecker, builds?: () => boolean): Promise<Response> {
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  const server = createServer(src, version, seats, builds);
  await server.connect(transport);
  try {
    return await transport.handleRequest(request, parsedBody === undefined ? undefined : { parsedBody });
  } finally {
    // the JSON answer is complete once handleRequest returns, so the per-request server can go
    await server.close();
  }
}
