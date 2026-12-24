import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import jwt from "jsonwebtoken";
import request from "supertest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import app, { closeMcpTransports } from "../src/app.js";

const secret = "combined-mcp-test-secret";
const userId = "64c000000000000000000099";
const token = jwt.sign({}, secret, { subject: userId });
const servers = [];
const clients = [];
const previewPayload = { preview: { fingerprint: "b".repeat(64), restaurant: [{ id: "R001", name: "Cafe" }], items: [{ dishId: "D0001", quantity: 1, subtotal: 100, available: true }], subtotal: 100, fees: 0, total: 100, availability: true, restrictionsVerified: true, eta: { minutes: null, status: "unavailable" } } };

async function startCombinedServer() {
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  servers.push(server);
  return server;
}

async function closeServer(server) {
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
}

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close().catch(() => {})));
  await closeMcpTransports();
  await Promise.all(servers.splice(0).map(closeServer));
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("combined Express and Streamable HTTP service", () => {
  it("serves health, API routes, and MCP on the same HTTP listener", async () => {
    const server = await startCombinedServer();
    const base = `http://127.0.0.1:${server.address().port}`;
    const health = await fetch(`${base}/health`);
    const api = await request(server).post("/api/auth/login").send({ email: "bad", password: "x" });
    const mcp = await fetch(`${base}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(health.status).toBe(200);
    expect(api.status).toBe(400);
    expect(mcp.status).toBe(401);
  });

  it("lists and calls MCP tools, authenticating each request as the verified backend user", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const realFetch = globalThis.fetch;
    const calls = [];
    vi.stubGlobal("fetch", vi.fn(async (input, options = {}) => {
      const url = String(input);
      calls.push({ url, options });
      if (url.endsWith("/api/auth/me")) {
        expect(options.headers.Authorization).toBe(`Bearer ${token}`);
        return Response.json({ user: { id: userId, supportedDiet: "veg" } });
      }
      if (url.endsWith("/api/cart")) return Response.json({ cart: { items: [] } });
      if (url.endsWith("/api/orders/preview")) return Response.json(previewPayload);
      if (url.endsWith("/api/orders")) return Response.json({ orders: [{ _id: "order-1" }] }, { status: 201 });
      return Response.json({});
    }));
    const server = await startCombinedServer();
    const client = new Client({ name: "combined-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } }, fetch: realFetch });
    await client.connect(transport);
    clients.push(client);

    const listed = await client.listTools();
    const cart = await client.callTool({ name: "get_cart", arguments: {} });
    expect(listed.tools).toHaveLength(10);
    expect(cart.structuredContent.data.cart.items).toEqual([]);
    expect(calls.filter(({ url }) => url.endsWith("/api/auth/me")).length).toBeGreaterThanOrEqual(3);
  });

  it("keeps preview and confirmation state across separate MCP requests and fails closed for missing or expired previews", async () => {
    const realFetch = globalThis.fetch;
    const exchanges = [];
    vi.stubGlobal("fetch", vi.fn(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/me")) return Response.json({ user: { id: userId } });
      if (url.endsWith("/api/orders/preview")) return Response.json(previewPayload);
      if (url.endsWith("/api/orders")) return Response.json({ orders: [{ _id: "confirmed-order" }] }, { status: 201 });
      return Response.json({});
    }));
    const server = await startCombinedServer();
    const client = new Client({ name: "preview-test", version: "1.0.0" });
    const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
      fetch: async (...args) => {
        const response = await realFetch(...args);
        exchanges.push({ status: response.status, contentType: response.headers.get("content-type"), sessionId: response.headers.get("mcp-session-id"), body: await response.clone().text() });
        return response;
      },
    });
    await client.connect(transport);
    clients.push(client);

    const preview = await client.callTool({ name: "preview_order", arguments: { deliveryAddress: "Home", paymentMethod: "cod" } });
    const confirmed = await client.callTool({ name: "confirm_order", arguments: { previewId: preview.structuredContent.data.previewId, confirmed: true } });
    expect(confirmed.structuredContent.data.orders[0]._id).toBe("confirmed-order");
    const missing = await client.callTool({ name: "confirm_order", arguments: { previewId: "11111111-1111-4111-8111-111111111111", confirmed: true } });
    expect(missing.isError).toBe(true);
    expect(missing.structuredContent.error.code).toBe("PREVIEW_EXPIRED");

    const expiredPreview = await client.callTool({ name: "preview_order", arguments: { deliveryAddress: "Home", paymentMethod: "cod" } });
    let now = Date.now();
    vi.spyOn(Date, "now").mockImplementation(() => now);
    // Expiry is checked on confirmation, while the preview timestamp is already stored.
    now += 11 * 60 * 1000;
    const expired = await client.callTool({ name: "confirm_order", arguments: { previewId: expiredPreview.structuredContent.data.previewId, confirmed: true } });
    expect(expired.isError).toBe(true);
    expect(expired.structuredContent.error.code).toBe("PREVIEW_EXPIRED");
    expect(exchanges.length).toBeGreaterThanOrEqual(7);
    expect(exchanges.every(({ sessionId }) => sessionId === null)).toBe(true);
    for (const exchange of exchanges) {
      expect([200, 202, 204]).toContain(exchange.status);
      if (exchange.body) {
        expect(exchange.contentType).toContain("application/json");
        expect(JSON.parse(exchange.body).jsonrpc).toBe("2.0");
      }
    }
  });

  it("forwards the Genie gateway directly to /mcp without recursing through the gateway", async () => {
    vi.stubEnv("JWT_SECRET", secret);
    const realFetch = globalThis.fetch;
    let targetUrl;
    const forwarding = vi.fn(async (input, options = {}) => {
      if (String(input) === targetUrl) return realFetch(input, options);
      if (String(input).endsWith("/api/auth/me")) return Response.json({ user: { id: userId } });
      return Response.json({});
    });
    vi.stubGlobal("fetch", forwarding);
    const server = await startCombinedServer();
    targetUrl = `http://127.0.0.1:${server.address().port}/mcp`;
    vi.stubEnv("MCP_SERVER_URL", targetUrl);
    const response = await request(server).post("/api/genie/mcp").set("Authorization", `Bearer ${token}`).send({ jsonrpc: "2.0", id: 7, method: "tools/list" });
    expect(response.status).toBe(200);
    expect(response.body.result.tools).toHaveLength(10);
    expect(forwarding.mock.calls.filter(([url]) => String(url) === targetUrl)).toHaveLength(1);
  });
});
