# Current architecture

## Application boundaries

- `frontend/` is the React/Vite client. It uses `VITE_API_BASE_URL` when set,
  defaults to localhost during development, and uses same-origin `/api` paths
  in production when no API base URL is supplied.
- `backend/` owns the Express API, Mongoose models, authentication, customer
  commerce flows, AI recommendations, and admin management.
- `mcp-server/` remains an unimplemented package boundary; no transport or
  tools are registered yet.
- `dataset/` contains catalog data and evaluation intents. Application runtime
  code does not seed these records. The explicit seed command upserts catalog
  values only when `SEED_ALLOW_UPSERT=true` is set by an operator.
- `evaluations/` contains the evaluation directory structure; no evaluation
  runner or report is currently implemented.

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
