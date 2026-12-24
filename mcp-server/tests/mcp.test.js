import { afterEach, describe, expect, it, vi } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createMcpHttpServer } from "../src/server.js";

const testServers = [];
const testClients = [];
const previewPayload = { preview: { fingerprint: "a".repeat(64), restaurant: [{ id: "R001", name: "Cafe" }], items: [{ dishId: "D0001", quantity: 1, subtotal: 100, available: true }], subtotal: 100, fees: 0, total: 100, availability: true, restrictionsVerified: true, eta: { minutes: null, status: "unavailable" } } };

async function connect({ fetchImpl, token = "valid-token" } = {}) {
  const server = createMcpHttpServer({ backendUrl: "http://backend.test", fetchImpl: fetchImpl ?? vi.fn(async (url) => {
    if (String(url).endsWith("/api/auth/me")) return Response.json({ user: { id: "user-1", supportedDiet: "veg" } });
    if (String(url).endsWith("/api/orders/preview")) return Response.json(previewPayload);
    if (String(url).endsWith("/api/orders")) return Response.json({ orders: [{ _id: "order-1" }] }, { status: 201 });
    return Response.json({ cart: { items: [] } });
  }) });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  testServers.push(server);
  const client = new Client({ name: "twiggy-mcp-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.address().port}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } });
  await client.connect(transport);
  testClients.push(client);
  return { client, transport, server };
}

afterEach(async () => {
  await Promise.all(testClients.splice(0).map((client) => client.close().catch(() => {})));
  await Promise.all(testServers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

describe("Streamable HTTP MCP tools", () => {
  it("works with the official MCP SDK client and publishes the ten typed tools", async () => {
    const { client } = await connect();
    const tools = await client.listTools();
    expect(tools.tools.map(({ name }) => name).sort()).toEqual(["add_to_cart", "confirm_order", "get_cart", "get_order_status", "get_restaurant_menu", "preview_order", "remove_from_cart", "search_dishes", "search_restaurants", "update_cart_item"].sort());
    expect(tools.tools.find(({ name }) => name === "confirm_order").inputSchema.properties.confirmed.const).toBe(true);
  });

  it("rejects missing credentials before serving MCP requests", async () => {
    const server = createMcpHttpServer({ backendUrl: "http://backend.test", fetchImpl: vi.fn() });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)); testServers.push(server);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } } }) });
    expect(response.status).toBe(401);
  });

  it("validates the bearer token against backend auth on each MCP request", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ error: "Invalid or expired token" }, { status: 401 }));
    const server = createMcpHttpServer({ backendUrl: "http://backend.test", fetchImpl });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)); testServers.push(server);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: "POST", headers: { Authorization: "Bearer invalid", "Content-Type": "application/json" }, body: "{}" });
    expect(response.status).toBe(401);
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it("preserves the 1 MiB MCP request-body limit", async () => {
    const fetchImpl = vi.fn(async () => Response.json({ user: { id: "user-1" } }));
    const server = createMcpHttpServer({ backendUrl: "http://backend.test", fetchImpl });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve)); testServers.push(server);
    const response = await fetch(`http://127.0.0.1:${server.address().port}/mcp`, { method: "POST", headers: { Authorization: "Bearer valid", "Content-Type": "application/json" }, body: `{"padding":"${"x".repeat(1024 * 1024)}"}` });
    expect(response.status).toBe(413);
  });

  it("keeps preview ownership scoped to the authenticated backend user", async () => {
    const { client } = await connect();
    const preview = await client.callTool({ name: "preview_order", arguments: { deliveryAddress: "Home", paymentMethod: "cod" } });
    const previewId = preview.structuredContent.data.previewId;
    const other = await connect({ token: "other-user-token", fetchImpl: vi.fn(async () => Response.json({ user: { id: "user-2" } })) });
    const rejected = await other.client.callTool({ name: "confirm_order", arguments: { previewId, confirmed: true } });
    expect(rejected.isError).toBe(true);
    expect(rejected.structuredContent.error.code).toBe("PREVIEW_EXPIRED");
  });

  it("does not place an order on preview and requires explicit confirmation", async () => {
    const fetchImpl = vi.fn(async (url) => {
      if (String(url).endsWith("/api/auth/me")) return Response.json({ user: { id: "user-1" } });
      if (String(url).endsWith("/api/orders/preview")) return Response.json(previewPayload);
      if (String(url).endsWith("/api/orders")) return Response.json({ orders: [{ _id: "order-1" }] }, { status: 201 });
      return Response.json({});
    });
    const { client } = await connect({ fetchImpl });
    const preview = await client.callTool({ name: "preview_order", arguments: { deliveryAddress: "Home", paymentMethod: "cod" } });
    expect(fetchImpl.mock.calls.some(([url]) => String(url).endsWith("/api/orders"))).toBe(false);
    const previewId = preview.structuredContent.data.previewId;
    const confirmation = await client.callTool({ name: "confirm_order", arguments: { previewId, confirmed: true } });
    expect(confirmation.structuredContent.data.orders).toHaveLength(1);
    const orderCall = fetchImpl.mock.calls.find(([url]) => String(url).endsWith("/api/orders"));
    expect(orderCall[1].headers["X-Checkout-Preview"]).toBe("a".repeat(64));
    expect(orderCall[1].headers["X-Checkout-Confirmed"]).toBe("true");
  });

  it("rejects malformed tool inputs and returns useful backend errors", async () => {
    const { client } = await connect({ fetchImpl: vi.fn(async (url) => {
      if (String(url).endsWith("/api/auth/me")) return Response.json({ user: { id: "user-1" } });
      return Response.json({ error: "This dish is currently unavailable" }, { status: 409 });
    }) });
    const invalid = await client.callTool({ name: "add_to_cart", arguments: { userId: "someone-else", dishId: "bad", quantity: 1 } });
    expect(invalid.isError).toBe(true);
    const upstream = await client.callTool({ name: "add_to_cart", arguments: { dishId: "D0001", quantity: 1 } });
    expect(upstream.structuredContent.error).toMatchObject({ code: "CONFLICT", message: "This dish is currently unavailable" });
  });
});
