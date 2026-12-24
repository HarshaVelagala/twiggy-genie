import { apiRequest } from "./api.js";

let nextId = 1;
const protocolVersion = "2025-03-26";

async function rpc(method, params) {
  const id = nextId++;
  const response = await apiRequest("/api/genie/mcp", {
    method: "POST",
    headers: initialized ? { "MCP-Protocol-Version": protocolVersion } : {},
    body: JSON.stringify({ jsonrpc: "2.0", id, method, ...(params === undefined ? {} : { params }) }),
  });
  if (response.error) throw new Error(response.error.message ?? "MCP request failed");
  return response.result;
}

let initialized = false;
export async function initializeMcpClient() {
  if (initialized) return;
  await rpc("initialize", {
    protocolVersion,
    capabilities: {},
    clientInfo: { name: "twiggy-genie-web", version: "1.0.0" },
  });
  await apiRequest("/api/genie/mcp", {
    method: "POST",
    headers: { "MCP-Protocol-Version": protocolVersion },
    body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
  });
  initialized = true;
}

export async function listMcpTools() {
  await initializeMcpClient();
  const result = await rpc("tools/list", {});
  return result?.tools ?? [];
}

export async function callMcpTool(name, args = {}) {
  await initializeMcpClient();
  const result = await rpc("tools/call", { name, arguments: args });
  const callResult = result?.content ? result : result?.result;
  if (!callResult) throw new Error("MCP returned an empty tool result");
  if (callResult.isError) {
    const message = callResult.structuredContent?.error?.message ?? callResult.content?.[0]?.text ?? "MCP tool failed";
    throw Object.assign(new Error(message), { code: callResult.structuredContent?.error?.code ?? "MCP_TOOL_ERROR" });
  }
  const structured = callResult.structuredContent;
  if (!structured?.ok) throw Object.assign(new Error("MCP tool returned an invalid structured result"), { code: "INVALID_MCP_RESULT" });
  return structured.data;
}

export function resetMcpClientForTests() {
  initialized = false;
  nextId = 1;
}
