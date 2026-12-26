# Twiggy Genie

Twiggy Genie is a monorepo for a food discovery and ordering application. The
backend and frontend implement the customer application. The MCP package
provides authenticated tools over stateless Streamable HTTP; see
`mcp-server/README.md` for its scope and limitations.

## Project layout

- `backend/`: Express API, MongoDB/Mongoose models, cookie and bearer-token
  authentication, customer and admin routes, and Gemini-backed recommendations.
- `frontend/`: React/Vite application with restaurant discovery, cart, orders,
  profiles, recommendations, and admin pages.
- `mcp-server/`: official MCP SDK server exposing authenticated discovery,
  cart, order preview, confirmation, and order status tools.
- `dataset/`: restaurant, dish, and sample intent data. The application does
  not automatically import these files at startup.
- `evaluations/`: deterministic competition-style scenarios, runner, and
  machine-readable/readable reports.

## Requirements and installation

- Node.js 20.19.0 or newer
- npm 9 or newer (npm 10 or newer recommended)
- A MongoDB Atlas deployment (or another MongoDB deployment supporting
  transactions) for persistent backend features

Install dependencies from the repository root:

```sh
npm install
```

Copy each relevant `.env.example` to the corresponding app's `.env` file and
fill in values locally. Do not commit environment files. The backend loads
`backend/.env`; Vite reads `frontend/.env` at build/dev startup. The MCP server
loads `mcp-server/.env` and uses the existing backend JWT for each client.

## Environment variables

### Backend (`backend/.env`)

`MONGODB_URI` is required for backend startup. `JWT_SECRET` is required for
authentication. In production, set `NODE_ENV=production` and configure
`CORS_ORIGINS` with the exact browser frontend origin(s); cookie-authenticated
state-changing requests also check this origin list. `PORT` is optional when
the platform supplies it. Set `TRUST_PROXY_HOPS` to the exact trusted
reverse-proxy hop count (use `0` when no proxy is in front of Express).

`GEMINI_API_KEY` enables recommendations; `GEMINI_MODEL` optionally selects a
model. Optional cookie settings are `AUTH_COOKIE_SAME_SITE`,
`AUTH_COOKIE_SECURE`, and `AUTH_COOKIE_DOMAIN`. Optional rate-limit settings
are `API_RATE_WINDOW_MS`, `API_RATE_MAX`, `AUTH_RATE_WINDOW_MS`,
`AUTH_RATE_MAX`, `AI_RATE_WINDOW_MS`, and `AI_RATE_MAX`. The standalone and
Render server use in-process counters; Vercel uses shared MongoDB counters.
`MCP_SERVER_URL` points directly to the MCP Streamable HTTP endpoint used by
the authenticated Genie gateway. In combined local mode, use
`http://127.0.0.1:3000/mcp`.

`SEED_ALLOW_UPSERT` and `ADMIN_BOOTSTRAP_EMAIL` are operator-only settings
described below. Do not set them as routine application configuration.

### MCP standalone development (`mcp-server/.env`)

`BACKEND_API_URL` points to the backend origin; `PORT` sets the standalone MCP HTTP port.
In production, `MCP_ALLOWED_HOSTS` must list exact accepted Host header values.
`MCP_ALLOWED_ORIGINS` optionally lists exact Origin values. MCP users
authenticate by sending their backend-issued JWT as a Bearer token; no separate
MCP secret is configured. See `mcp-server/README.md` before exposing the
endpoint.

### Frontend (`frontend/.env`)

`VITE_API_BASE_URL` is the backend origin/base URL. It defaults to
`http://localhost:3000` in development and same-origin `/api` requests in a
production build when unset. Set it when the deployed API uses a separate
origin. Values prefixed with `VITE_` are included in browser assets and must
not be secrets.

## Local development

Start the backend and frontend together:

```sh
npm run dev
```

The backend defaults to port `3000`; Vite defaults to `5173`. Backend startup
requires a working `MONGODB_URI`. The backend mounts MCP at
`http://127.0.0.1:3000/mcp`, so Genie shares one listener. You can also start
either application with `npm run dev:backend` or `npm run dev:frontend`. The
standalone MCP workflow remains available: set
`MCP_SERVER_URL=http://localhost:3001/mcp` in `backend/.env`, set
`BACKEND_API_URL=http://localhost:3000` in `mcp-server/.env`, then run
`npm run dev:mcp`. MCP operations require a valid backend JWT. MCP tests use the official SDK
client against a mocked backend; no hosted client or live database session has
been verified.

## MongoDB Atlas

Create an Atlas project and transaction-capable cluster, add a least-privilege
database user, and configure Atlas network access for the backend's egress
address. Put the Atlas connection string in `backend/.env` as `MONGODB_URI`;
do not print or commit it. Checkout uses MongoDB transactions, so the selected
deployment must support them. Database health is available at
`GET /health/database`; `GET /health` reports process health only.

Catalog data is not imported on server startup. The backend `seed` command
upserts restaurants and dishes and can overwrite catalog fields. It refuses to
run unless `SEED_ALLOW_UPSERT=true` is explicitly set. Use it only for an
intentional, reviewed catalog operation, never as a deployment start command.

## Authentication and API

The API supports registration and login at `/api/auth/register` and
`/api/auth/login`; session restoration is `GET /api/auth/me`. Profile routes
are `GET` and `PUT /api/users/profile`.

The frontend requests cookie-only login. The backend sets a seven-day,
HTTP-only auth cookie and a readable CSRF cookie. The frontend sends cookies
with requests and echoes the CSRF cookie in `X-CSRF-Token` on state-changing
requests. For cross-origin deployments where the frontend cannot read that
cookie, authenticated session restoration returns the CSRF token for in-memory
use; it does not return a JWT. Cookie-authenticated writes also require an
exact trusted `Origin`.
`POST /api/auth/logout` clears both cookies. Bearer JWTs remain supported for
external clients. Production cookies always use `Secure`; cross-site frontend
and API deployments may require `AUTH_COOKIE_SAME_SITE=none` and HTTPS. Browser
third-party-cookie policies may still affect cross-site sessions.

Public discovery routes include `/api/restaurants`,
`/api/restaurants/:id`, `/api/restaurants/:id/menu`, `/api/dishes`, and
`/api/dishes/:id`. Customer cart and order routes require authentication; admin
routes are under `/api/admin` and check the stored user role on each request.
Checkout recalculates prices from database records and uses a transaction.

## Gemini recommendations

Set `GEMINI_API_KEY` in `backend/.env` to enable authenticated
`POST /api/ai/recommend` requests. `GEMINI_MODEL` is optional; the current
default is `gemini-3.5-flash-lite`. The key stays on the backend. The backend
applies dietary, allergen, budget, spice, city, and cuisine filters to database
records and passes the resulting candidates to Gemini for explanations. Gemini
cannot add dishes: returned IDs and explanation reasons are validated against
those candidates. The data has no verified vegan field, so vegan compatibility
is not claimed and vegan requests are withheld.

## Stateful Genie ordering

Signed-in customers can open `/genie`. The interface keeps the conversation and
food constraints in browser session storage, while cart, menu, preview and
confirmation actions call the implemented MCP tools over Streamable HTTP. The
backend exposes an authenticated MCP gateway at `/api/genie/mcp`; it forwards
the verified session token server-to-server, so the browser never receives a
JWT. In combined mode the gateway targets the mounted
`http://127.0.0.1:3000/mcp` handler in the same process. The standalone MCP
development workflow remains available as described in Local development.

Genie uses explicit intent handling and clarifies ambiguous selections. It
preserves saved and conversational diet, allergen, spice, city, and total
budget restrictions, and rechecks the full basket through the backend preview
before confirmation. Users must approve a newly displayed complete preview;
any subsequent edit clears that approval. Menu text is displayed as untrusted
catalog content. Tool activity is shown in the chat; requests are not streamed.

## Admin access

New accounts are customers; registration and profile updates cannot assign an
admin role. To promote an existing account, set `ADMIN_BOOTSTRAP_EMAIL` in
`backend/.env` for the trusted operator session and run:

```sh
npm run admin:promote --workspace=@twiggy-genie/backend -- admin@example.com
```

The argument must match the configured existing account email. The command
changes that user's role in MongoDB. Remove the variable after the operation.
There is no public admin registration endpoint.

## Verification commands

From the repository root:

```sh
npm test
npm run lint --workspace=@twiggy-genie/frontend
npm run build
```

The root test command runs workspace test scripts. The frontend has lint and
build scripts; backend and MCP have no separate lint/build scripts. MCP tests
exercise a local session with the official SDK client against a mocked
backend.

## Render backend deployment

The root `render.yaml` defines one persistent Node.js Web Service on Render's
Free plan. The Express API and MCP endpoint share one Node process and listener.
In Render,
connect the repository and use the Blueprint so the monorepo root remains the
working directory for the shared npm lockfile.

The exact commands are:

```sh
npm ci
npm run start --workspace=@twiggy-genie/backend
```

The backend waits for MongoDB before binding to `0.0.0.0` on Render's `PORT`.
The Blueprint sets `NODE_ENV=production` and `TRUST_PROXY_HOPS=1`; verify the
proxy-hop count against the deployed ingress path. Set these environment
variable names in Render's environment settings:

- Required manual names: `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`,
  `MCP_ALLOWED_HOSTS`
- Set by the Blueprint: `NODE_ENV`, `TRUST_PROXY_HOPS`,
  `AUTH_COOKIE_SAME_SITE`, `BACKEND_API_URL`, `MCP_SERVER_URL`
- Optional: `MCP_ALLOWED_ORIGINS`
- Optional: `GEMINI_API_KEY`, `GEMINI_MODEL`, `AUTH_COOKIE_DOMAIN`, and the
  rate-limit settings listed above
- Supplied by Render: `PORT`

`CORS_ORIGINS` must contain exact HTTPS frontend origins, without paths. The
Blueprint sets `AUTH_COOKIE_SAME_SITE=none` for the Vercel/Render cross-site
deployment; production sets `Secure` on cookies and leaves `AUTH_COOKIE_DOMAIN`
unset for host-only cookies. Browser third-party-cookie restrictions
may still affect cross-site sessions. MongoDB Atlas network access must allow
the deployed Render service's outbound address or ranges. The cluster must
support multi-document transactions because checkout uses them.

Render checks `/health` for process availability. `/health/database` separately
checks the MongoDB connection and can be used for dependency monitoring. MCP
preview state remains in process memory and is lost on restart, requiring a
fresh preview before confirmation. Render Free may sleep when idle and may
restart; it does not provide an always-responsive availability guarantee.
No Render deployment was performed as part of preparing this repository.

## Vercel deployment

Create two Vercel projects from this repository. Keep the projects on custom
hostnames under the same parent domain (for example, `app.example.com` and
`api.example.com`) so credentialed browser requests remain same-site.

For the frontend project, set:

- **Root Directory:** `frontend` (keep “Include files outside the Root
  Directory” enabled so the root npm workspace lockfile is available)
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** configured by `frontend/vercel.json` to install only
  the frontend workspace using the monorepo root lockfile
- **Environment Variable:** `VITE_API_BASE_URL` set to the backend origin, with
  no `/api` suffix.

For the backend project, set **Root Directory** to `backend` and enable
**Include files outside the Root Directory** so the MCP workspace import and
root workspace lockfile are available. `backend/vercel.json` installs the
backend and MCP workspaces from that lockfile. Vercel detects the exported
Express app in `src/app.js` and runs it as a Node.js Function; do not use
`src/server.js` as the Function entry point.

Set these backend project variables in Production and in Preview if preview
deployments should use the API:

- Required secrets/settings: `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`,
  `BACKEND_API_URL`, `MCP_SERVER_URL`, and `MCP_ALLOWED_HOSTS`.
- Set `NODE_ENV=production`, `AUTH_COOKIE_SAME_SITE=none`, and
  `TRUST_PROXY_HOPS=1`.
- Optional: `MCP_ALLOWED_ORIGINS`, `GEMINI_API_KEY`, `GEMINI_MODEL`, and the
  existing rate-limit window and maximum settings.

`BACKEND_API_URL` is the backend origin. `MCP_SERVER_URL` must be that same
origin followed by `/mcp`. `MCP_ALLOWED_HOSTS` must contain the backend host,
including its port only if one is present. `CORS_ORIGINS` must list the exact
HTTPS frontend origin(s), without paths. Keep `AUTH_COOKIE_DOMAIN` unset for
host-only cookies. Configure `VITE_API_BASE_URL` on the frontend project to
the same backend origin.

The Function connects to Atlas on database-backed requests and reuses its
Mongoose connection while warm. Use a transaction-capable Atlas cluster. Vercel
Hobby does not provide fixed outbound IPs; do not use a broad Atlas IP rule if
the Atlas network allowlist is part of your security boundary. Vercel Static
IPs are a paid Pro/Enterprise feature; configure Atlas with those egress IPs
when using IP allowlisting.

Vercel rate limits use atomic fixed-window counters in the existing MongoDB
Atlas database, shared across Function instances. A TTL index removes expired
counters automatically. If the database or index is unavailable, API requests
fail closed with `503` instead of silently dropping rate protection. Local
development and the persistent Render startup continue to use the existing
per-process limiter. The rate-limit collection stores hashed client keys and
does not alter restaurant, dish, user, or order records. The application Atlas
database user needs permission to create the TTL index on this collection; the
backend creates that index once per warm Function instance.

The MCP endpoint remains stateless and handles each Streamable HTTP request in
one Function invocation. The `/api/genie/mcp` gateway and tool calls make
additional authenticated requests to the backend, so MCP usage can consume
more than one Function invocation per browser action. Checkout previews remain
client-held fingerprints and confirmation still rechecks the complete basket
inside the MongoDB transaction; a restart does not remove a database-backed
order or bypass the fresh-preview confirmation requirement. OAuth onboarding
for third-party MCP clients is not implemented. Competition-style evaluations
run with `npm run evaluate` and write JSON/Markdown reports under
`evaluations/reports/`.
