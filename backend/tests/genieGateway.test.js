import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app.js";

const userId = "64c000000000000000000077";
const secret = "genie-gateway-test-secret";
const auth = () => `Bearer ${jwt.sign({}, secret, { subject: userId })}`;

beforeEach(() => { vi.stubEnv("JWT_SECRET", secret); vi.stubEnv("MCP_SERVER_URL", "http://mcp.test/mcp"); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("authenticated MCP gateway", () => {
  it("requires backend authentication and only accepts supported MCP methods", async () => {
    const unauthenticated = await request(app).post("/api/genie/mcp").send({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const unsupported = await request(app).post("/api/genie/mcp").set("Authorization", auth()).send({ jsonrpc: "2.0", id: 1, method: "resources/list" });
    expect(unauthenticated.status).toBe(401);
    expect(unsupported.status).toBe(400);
  });

  it("forwards MCP protocol calls to the configured MCP service with the verified session token", async () => {
    const signedToken = jwt.sign({}, secret, { subject: userId });
    const fetchMock = vi.fn(async (_url, options) => {
      expect(options.headers.Authorization).toBe(`Bearer ${signedToken}`);
      expect(JSON.parse(options.body)).toMatchObject({ jsonrpc: "2.0", method: "tools/list" });
      return Response.json({ jsonrpc: "2.0", id: 4, result: { tools: [] } });
    });
    vi.stubGlobal("fetch", fetchMock);
    const response = await request(app).post("/api/genie/mcp").set("Authorization", `Bearer ${signedToken}`).set("MCP-Protocol-Version", "2025-03-26").send({ jsonrpc: "2.0", id: 4, method: "tools/list" });
    expect(response.status).toBe(200);
    expect(response.body.result.tools).toEqual([]);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("refuses gateway URLs so MCP forwarding cannot recurse into the gateway", async () => {
    vi.stubEnv("MCP_SERVER_URL", "http://127.0.0.1:3000/api/genie/mcp");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const response = await request(app).post("/api/genie/mcp").set("Authorization", auth()).send({ jsonrpc: "2.0", id: 5, method: "tools/list" });
    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
