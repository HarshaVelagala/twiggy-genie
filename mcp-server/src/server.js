import { createServer } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { authenticateToken } from "./api.js";
import { registerTools } from "./tools.js";

function readBearer(request) {
  const value = request.headers.authorization;
  if (typeof value !== "string") return null;
  const match = /^Bearer ([^\s]+)$/.exec(value);
  return match?.[1] ?? null;
}

async function readJson(request, maxBytes = 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > maxBytes) throw Object.assign(new Error("Request body too large"), { status: 413 });
    chunks.push(chunk);
  }
  if (!size) return undefined;
  try { return JSON.parse(Buffer.concat(chunks).toString("utf8")); }
  catch { throw Object.assign(new Error("Invalid JSON request body"), { status: 400 }); }
}

export function createMcpRequestHandler({ backendUrl, fetchImpl = (...args) => globalThis.fetch(...args), allowedHosts = [], allowedOrigins = [] }) {
  if (!backendUrl) throw new Error("BACKEND_API_URL is required");
  const activeTransports = new Set();
  const handler = async (request, response, next) => {
    const originalUrl = request.originalUrl ?? request.url ?? "/";
    const url = new URL(originalUrl, "http://localhost");
    if (url.pathname !== "/mcp") { response.writeHead(404).end(); return; }
    if (!new Set(["POST", "GET", "DELETE"]).has(request.method ?? "")) { response.writeHead(405, { Allow: "POST, GET, DELETE" }).end(); return; }
    const token = readBearer(request);
    if (!token) { response.writeHead(401, { "WWW-Authenticate": "Bearer", "Content-Type": "application/json" }).end(JSON.stringify({ error: "Authentication required" })); return; }
    let transport;
    const mountedUrl = request.url;
    try {
      const user = await authenticateToken({ baseUrl: backendUrl, token, fetchImpl });
      const body = request.method === "POST" ? await readJson(request) : undefined;
      const mcp = new McpServer({ name: "twiggy-genie", version: "1.0.0" });
      registerTools(mcp, { baseUrl: backendUrl, token, userId: user.id, fetchImpl });
      transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true, allowedHosts: allowedHosts.length ? allowedHosts : undefined, allowedOrigins: allowedOrigins.length ? allowedOrigins : undefined, enableDnsRebindingProtection: allowedHosts.length > 0 || allowedOrigins.length > 0 });
      activeTransports.add(transport);
      await mcp.connect(transport);
      // Express strips the mounted prefix from req.url. The SDK must see the
      // public MCP path while handling the request.
      request.url = originalUrl;
      await transport.handleRequest(request, response, body);
    } catch (error) {
      if (error.status === 413 || error.status === 400) {
        if (!response.headersSent) response.writeHead(error.status, { "Content-Type": "application/json" }).end(JSON.stringify({ error: error.message }));
        return;
      }
      const status = error.status === 401 ? 401 : error.status === 503 ? 503 : error.status === 413 ? 413 : error.status === 400 ? 400 : 502;
      if (!response.headersSent) response.writeHead(status, { "Content-Type": "application/json", ...(status === 401 ? { "WWW-Authenticate": "Bearer" } : {}) }).end(JSON.stringify({ error: status === 401 ? "Authentication required" : error.message || "MCP request failed" }));
      else response.end();
      if (next && !response.headersSent) next(error);
    } finally {
      request.url = mountedUrl;
      if (transport) {
        activeTransports.delete(transport);
        await transport.close().catch(() => {});
      }
    }
  };
  handler.closeTransports = async () => {
    await Promise.all([...activeTransports].map((transport) => transport.close().catch(() => {})));
    activeTransports.clear();
  };
  return handler;
}

export function createMcpHttpServer(options) {
  const server = createServer(createMcpRequestHandler(options));
  return server;
}
