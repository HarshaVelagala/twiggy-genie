import { describe, expect, it, vi } from "vitest";
import { closeServiceResources } from "../src/services/shutdown.js";

describe("combined service shutdown", () => {
  it("closes active MCP transports, the HTTP listener, and MongoDB in order", async () => {
    const calls = [];
    const server = { close: vi.fn((callback) => { calls.push("http"); callback(); }) };
    await closeServiceResources({
      closeMcpTransports: async () => calls.push("mcp"),
      server,
      disconnectDatabase: async () => calls.push("mongodb"),
    });
    expect(calls).toEqual(["mcp", "http", "mongodb"]);
    expect(server.close).toHaveBeenCalledOnce();
  });

  it("attempts every close even when an earlier resource fails", async () => {
    const calls = [];
    await expect(closeServiceResources({
      closeMcpTransports: async () => { calls.push("mcp"); throw new Error("mcp close"); },
      server: { close: (callback) => { calls.push("http"); callback(); } },
      disconnectDatabase: async () => calls.push("mongodb"),
    })).rejects.toBeInstanceOf(AggregateError);
    expect(calls).toEqual(["mcp", "http", "mongodb"]);
  });
});
