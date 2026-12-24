# Twiggy Genie

Twiggy Genie is a monorepo for a food discovery and ordering application. The
backend and frontend implement the current application. The MCP server package
is a scaffold only: it does not currently expose a transport or tools.

## Project layout

- `backend/`: Express API, MongoDB/Mongoose models, cookie and bearer-token
  authentication, customer and admin routes, and Gemini-backed recommendations.
- `frontend/`: React/Vite application with restaurant discovery, cart, orders,
  profiles, recommendations, and admin pages.
- `mcp-server/`: reserved package boundary; not currently usable as an MCP
  server.
- `dataset/`: restaurant, dish, and sample intent data. The application does
  not automatically import these files at startup.
- `evaluations/`: evaluation scripts and reports are not implemented.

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
`backend/.env`; Vite reads `frontend/.env` at build/dev startup. The MCP example
lists future settings, but the current MCP scaffold does not use them.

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
`AUTH_COOKIE_SECURE`, and `AUTH_COOKIE_DOMAIN`. Optional in-process rate-limit
settings are `API_RATE_WINDOW_MS`, `API_RATE_MAX`, `AUTH_RATE_WINDOW_MS`,
`AUTH_RATE_MAX`, `AI_RATE_WINDOW_MS`, and `AI_RATE_MAX`.

`SEED_ALLOW_UPSERT` and `ADMIN_BOOTSTRAP_EMAIL` are operator-only settings
described below. Do not set them as routine application configuration.

### MCP (`mcp-server/.env.example`)

The scaffold lists `PORT`, `BACKEND_API_URL`, and `MCP_AUTH_SECRET`, but the
current MCP entry point does not read them because no MCP service is
implemented.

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
requires a working `MONGODB_URI`. You can also start either application with
`npm run dev:backend` or `npm run dev:frontend`. `npm run dev:mcp` does not
provide usable MCP functionality because the MCP scaffold exits without
starting a service.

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
requests. Cookie-authenticated writes also require an exact trusted `Origin`.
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

The root test command runs workspaces that define a test script. The frontend
has lint and build scripts; the backend and MCP packages currently have no lint
or build scripts. The MCP package has no tests.

## Render backend deployment

The root `render.yaml` defines a persistent Node.js Web Service. In Render,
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

- Required: `MONGODB_URI`, `JWT_SECRET`, `CORS_ORIGINS`
- Set by the Blueprint: `NODE_ENV`, `TRUST_PROXY_HOPS`
- Optional: `GEMINI_API_KEY`, `GEMINI_MODEL`, `AUTH_COOKIE_SAME_SITE`,
  `AUTH_COOKIE_DOMAIN`, and the rate-limit settings listed above
- Supplied by Render: `PORT`

`CORS_ORIGINS` must contain exact HTTPS frontend origins, without paths. For a
frontend hosted on a separate site, configure `AUTH_COOKIE_SAME_SITE=none`;
production sets `Secure` on cookies. Browser third-party-cookie restrictions
may still affect cross-site sessions. MongoDB Atlas network access must allow
the deployed Render service's outbound address or ranges. The cluster must
support multi-document transactions because checkout uses them.

Render checks `/health` for process availability. `/health/database` separately
checks the MongoDB connection and can be used for dependency monitoring. No
Render deployment was performed as part of preparing this repository.

## Vercel frontend deployment

Create a separate Vercel project for this repository and set:

- **Root Directory:** `frontend` (keep “Include files outside the Root
  Directory” enabled so the root npm workspace lockfile is available)
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Install Command:** configured by `frontend/vercel.json` to install only
  the frontend workspace using the monorepo root lockfile
- **Environment Variable:** `VITE_API_BASE_URL`

Set `VITE_API_BASE_URL` in Vercel’s Production environment to the Render
backend origin, replacing the placeholder
`https://<your-render-service>.onrender.com` with the actual Render service
URL. Do not append `/api`; the frontend adds API route paths itself. A trailing
`/api` is also normalized away. Set Preview separately if preview builds should
call a backend, and use a backend origin whose CORS allowlist includes each
preview origin.

The frontend keeps cookie credentials and CSRF headers on API calls. Since
Vercel and Render deployments commonly use different sites, configure the
backend with `AUTH_COOKIE_SAME_SITE=none`, HTTPS, and the exact Vercel origin in
`CORS_ORIGINS`. Preview origins must also be explicitly allowed by the backend
to use cookie-authenticated writes. Browser third-party-cookie restrictions
may still affect cross-site sessions.

Rate limits are in memory and per process, so multi-instance backend
deployments need an edge or shared limiter.
The MCP package is not implemented and should not be deployed as a usable
service. The evaluation directory has no runner or report implementation.
