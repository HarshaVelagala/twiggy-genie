# Current architecture

## Application boundaries

- `frontend/` is the React/Vite client. It uses `VITE_API_BASE_URL` when set,
  defaults to localhost during development, and uses same-origin `/api` paths
  in production when no API base URL is supplied.
- `backend/` owns the Express API, Mongoose models, authentication, customer
  commerce flows, AI recommendations, and admin management.
- `mcp-server/` implements ten typed MCP tools using the official MCP SDK's
  stateless Streamable HTTP transport. In the Render deployment, its request
  handler is mounted at `/mcp` in the backend Express app; the backend, MCP
  endpoint, and health/API routes share one Node process and one HTTP listener.
- `dataset/` contains catalog data and evaluation intents. Application runtime
  code does not seed these records. The explicit seed command upserts catalog
  values only when `SEED_ALLOW_UPSERT=true` is set by an operator.
- `evaluations/` contains deterministic competition-style scenarios, a runner,
  and generated JSON/Markdown reports. Run `npm run evaluate` to execute it.

## Combined Render service

`backend/src/server.js` is the only production entrypoint and binds the
platform `PORT` on `0.0.0.0` after MongoDB connects. The Express app routes
`/health`, `/health/database`, `/api/*`, and `/mcp` on that listener. The MCP
adapter uses `StreamableHTTPServerTransport` directly and keeps its 1 MiB
request limit separate from the API's 64 KiB JSON parser. The standalone
`npm run dev:mcp` workflow remains available for local development.

The Render Blueprint explicitly selects the Free plan. Set these names in the
Render service environment: `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`,
`MCP_ALLOWED_HOSTS`. The Blueprint sets `NODE_ENV=production`,
`TRUST_PROXY_HOPS=1`, `AUTH_COOKIE_SAME_SITE=none`,
`BACKEND_API_URL=http://127.0.0.1:10000`, and
`MCP_SERVER_URL=http://127.0.0.1:10000/mcp`. Render supplies `PORT`; the
internal URLs assume its default port of 10000. Keep `AUTH_COOKIE_DOMAIN`
unset so the API issues host-only cookies. Production forces Secure cookies.
`CORS_ORIGINS` must be a comma-separated list of exact Vercel HTTPS origins.
The MCP host allowlist must include `127.0.0.1:10000` and the public Render
hostname for direct MCP clients. `MCP_ALLOWED_ORIGINS` is optional; when
omitted, the backend's exact `CORS_ORIGINS` list is used.

The authenticated browser gateway forwards to `/mcp` directly. MCP
authentication validates the JWT through `/api/auth/me`, then tool operations
call backend APIs. This asynchronous loopback request flow does not call the
gateway recursively. Both internal URLs must stay on the same service origin.

Preview state is process-local, scoped by user, and expires after ten minutes.
One Render instance keeps requests consistent; a restart clears previews, so
the customer must request a fresh preview before confirming. Render Free can
sleep after inactivity and can restart; the public service is not guaranteed
to respond without a cold-start delay or remain continuously available.
MongoDB must support transactions. No Atlas data is changed by deployment.

## Backend security and operations

API requests use configured CORS origins, security response headers, a JSON
body limit, and per-process IP request limits. Authentication and Gemini
recommendation routes have stricter limits. When deployed behind a reverse
proxy, configure `TRUST_PROXY_HOPS` to the exact number of trusted hops so
Express can identify client IPs for rate limiting. Multi-instance deployments
also need an edge-level shared rate limit.

The frontend uses an HTTP-only JWT cookie and a readable double-submit CSRF
cookie for state-changing requests. It sends `credentials: include`, sends the
CSRF cookie value in `X-CSRF-Token`, and opts into cookie-only login responses
so JWTs are not returned to frontend JavaScript. The API validates exact
request origins and CSRF values for cookie-authenticated writes. Bearer JWT
requests remain supported for external clients. Admin authorization is checked against the
user role stored in MongoDB for each admin API request. New users default to
the customer role. Operators promote an existing account with the documented
CLI script; there is no public admin registration flow.

Order checkout uses MongoDB transactions. Admin order status changes use
conditional updates so a stale concurrent transition fails rather than
overwriting a newer status. Production MongoDB must support transactions.

## Known model boundaries

Restaurant and dish records use their dataset string IDs. Dish records do not
have an availability field; restaurant `is_open` controls order availability.
Dataset fields do not include dish category or vegan status, so those values
are not offered as supported filters or compatibility claims.
