import { afterEach, describe, expect, it, vi } from "vitest";

const apiRequest = vi.fn();
vi.mock("../src/services/api.js", () => ({ apiRequest }));
const { callMcpTool, initializeMcpClient, listMcpTools, resetMcpClientForTests } = await import("../src/services/mcpClient.js");

afterEach(() => { apiRequest.mockReset(); resetMcpClientForTests(); });

describe("Genie MCP browser protocol client", () => {
  it("initializes Streamable HTTP JSON-RPC and calls the named MCP tool through the authenticated gateway", async () => {
    apiRequest
      .mockResolvedValueOnce({ result: { protocolVersion: "2025-03-26" } })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ result: { tools: [{ name: "search_dishes" }] } })
      .mockResolvedValueOnce({ result: { structuredContent: { ok: true, data: { data: [{ id: "D0001" }] } }, content: [{ type: "text", text: "result" }] } });

    await initializeMcpClient();
    const tools = await listMcpTools();
    const result = await callMcpTool("search_dishes", { search: "dosa" });
    expect(tools).toEqual([{ name: "search_dishes" }]);
    expect(result.data[0].id).toBe("D0001");
    expect(apiRequest.mock.calls.map(([, options]) => JSON.parse(options.body).method)).toEqual(["initialize", "notifications/initialized", "tools/list", "tools/call"]);
    expect(JSON.parse(apiRequest.mock.calls[3][1].body).params).toEqual({ name: "search_dishes", arguments: { search: "dosa" } });
  });

  it("surfaces structured MCP tool failures", async () => {
    apiRequest
      .mockResolvedValueOnce({ result: { protocolVersion: "2025-03-26" } })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ result: { isError: true, structuredContent: { ok: false, error: { code: "CONFLICT", message: "Stale preview" } }, content: [] } });
    await expect(callMcpTool("confirm_order", { previewId: "p", confirmed: true })).rejects.toMatchObject({ code: "CONFLICT", message: "Stale preview" });
  });
});
