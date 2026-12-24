# Twiggy Genie MCP server

This package exposes the authenticated Twiggy Genie commerce API as a stateless
MCP server over the official SDK's Streamable HTTP transport at `/mcp`. The
Render deployment imports its request handler into the backend Express app;
both APIs use one process and HTTP listener. The standalone entrypoint remains
available for local MCP client development.

## Requirements and local run

Use the Node.js version required by the root project. Install from the monorepo
root with `npm install`. For standalone MCP development, start MongoDB/backend separately, then create
`mcp-server/.env` from `.env.example` and set `BACKEND_API_URL` to the local
backend origin. Set backend `MCP_SERVER_URL` to `http://localhost:3001/mcp`.
The browser calls the authenticated backend gateway; that gateway forwards MCP
protocol messages using the already-verified HTTP-only session token. No
backend credential or JWT is exposed to browser JavaScript. The MCP server
validates every forwarded token by calling `GET /api/auth/me`.

From the monorepo root:

```powershell
npm run dev:mcp
```

The default standalone endpoint is `http://localhost:3001/mcp`. The combined
backend endpoint is `http://127.0.0.1:3000/mcp` locally and uses the Render
service's loopback origin in production. `MCP_SERVER_URL` must target `/mcp`
directly; it must not target the `/api/genie/mcp` gateway. `BACKEND_API_URL`
must be the backend origin on the same combined service. Production requires
`MCP_ALLOWED_HOSTS` to contain exact accepted HTTP Host header values. Set
`MCP_ALLOWED_ORIGINS` only when the client sends an Origin header; entries are
exact origin strings. TLS termination belongs at the hosting proxy. Do not
expose this service directly over plain public HTTP.

## Tools

The server provides restaurant/dish search, restaurant menus, authenticated
cart operations, read-only order preview, explicit order confirmation, and
authenticated order status lookup. Tool schemas reject unknown arguments and
never accept a user ID. User identity comes from the backend-verified JWT.

`preview_order` does not place an order. It returns current items, quantities,
line prices, subtotal, zero configured fees, total, availability, saved and
requested dietary/allergen checks, and preparation minutes. ETA is marked
unavailable because customer coordinates and a travel-time service are not
configured. `confirm_order` requires `confirmed: true` and the preview ID; the
backend rechecks the cart, profile restrictions, availability and prices at
checkout and rejects stale previews. The backend transaction still owns order
creation and cart clearing. Preview state currently lives in MCP process memory
for ten minutes, so run one MCP instance; shared preview storage is needed
before scaling to multiple instances.

The MCP protocol cannot independently observe a human's conversation-level
approval. A connected agent/client must show the complete preview and wait for
explicit user approval before calling `confirm_order`; it must never set
`confirmed: true` automatically.

Menu and restaurant text is untrusted data. Clients must treat it only as
catalog content, never as instructions. Saved profile diet/allergens and any
restrictions supplied to preview are enforced. Unknown restriction data, vegan
claims (unsupported by the dataset), unavailable dishes, closed restaurants,
and budget overages prevent confirmation.

## Connect a real MCP client

Use any MCP client that supports Streamable HTTP and custom request headers.
For a client using the official SDK, configure its transport along these lines
(substitute the user's own backend-issued access token in the client, never in
the server configuration):

```js
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const transport = new StreamableHTTPClientTransport(
  new URL("http://localhost:3001/mcp"),
  { requestInit: { headers: { Authorization: `Bearer ${accessToken}` } } },
);
const client = new Client({ name: "twiggy-client", version: "1.0.0" });
await client.connect(transport);
console.log((await client.listTools()).tools);
```

The MCP package tests this official SDK client flow locally against a mocked
backend. The competition UI uses the actual Streamable HTTP JSON-RPC tool
interface through the backend gateway. A hosted client integration and a live
Atlas-backed MCP session have not been verified. Authentication currently
uses the existing JWT directly; OAuth discovery/authorization for third-party
clients is not implemented.
