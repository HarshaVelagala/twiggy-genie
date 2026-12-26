import { getAuthCookieOptions, getTrustedOrigins } from "./security.js";

function configurationError(message) {
  const error = new Error(message);
  error.name = "ConfigurationError";
  return error;
}

function parseUrl(value, name) {
  try { return new URL(value); } catch { throw configurationError(`${name} must be a valid URL`); }
}

export function configureVercelRuntime(app) {
  if (process.env.VERCEL !== "1") return;

  const hops = Number(process.env.TRUST_PROXY_HOPS ?? 1);
  if (!Number.isInteger(hops) || hops < 1) {
    throw configurationError("TRUST_PROXY_HOPS must be a positive integer on Vercel");
  }
  app.set("trust proxy", hops);

  const required = ["MONGODB_URI", "JWT_SECRET", "CORS_ORIGINS", "BACKEND_API_URL", "MCP_SERVER_URL", "MCP_ALLOWED_HOSTS"];
  for (const name of required) {
    if (!process.env[name]?.trim()) throw configurationError(`${name} is required on Vercel`);
  }

  let trustedOrigins;
  try { trustedOrigins = [...getTrustedOrigins()]; } catch {
    throw configurationError("CORS_ORIGINS must contain exact HTTP(S) origins without paths");
  }
  if (!trustedOrigins.length || trustedOrigins.some((origin) => new URL(origin).protocol !== "https:")) {
    throw configurationError("CORS_ORIGINS must contain at least one HTTPS frontend origin");
  }
  try { getAuthCookieOptions(); } catch (error) { throw configurationError(error.message); }

  const backend = parseUrl(process.env.BACKEND_API_URL.trim(), "BACKEND_API_URL");
  const mcp = parseUrl(process.env.MCP_SERVER_URL.trim(), "MCP_SERVER_URL");
  if (!["http:", "https:"].includes(backend.protocol) || backend.origin !== process.env.BACKEND_API_URL.trim() || backend.pathname !== "/" || backend.search || backend.hash || backend.username || backend.password) {
    throw configurationError("BACKEND_API_URL must be an HTTP(S) origin without credentials, path, query, or fragment");
  }
  if (mcp.protocol !== "https:" || mcp.origin !== backend.origin || mcp.pathname !== "/mcp" || mcp.search || mcp.hash || mcp.username || mcp.password) {
    throw configurationError("MCP_SERVER_URL must use BACKEND_API_URL and point directly to /mcp");
  }

  const allowedHosts = process.env.MCP_ALLOWED_HOSTS.split(",").map((value) => value.trim()).filter(Boolean);
  if (!allowedHosts.includes(mcp.host)) {
    throw configurationError("MCP_ALLOWED_HOSTS must include the MCP_SERVER_URL host");
  }
  const redisEndpoint = process.env.UPSTASH_REDIS_REST_URL?.trim();
  if (redisEndpoint) {
    const redisUrl = parseUrl(redisEndpoint, "UPSTASH_REDIS_REST_URL");
    if (redisUrl.protocol !== "https:" || redisUrl.username || redisUrl.password || redisUrl.search || redisUrl.hash) {
      throw configurationError("UPSTASH_REDIS_REST_URL must be an HTTPS origin or endpoint without credentials, query, or fragment");
    }
  }
}
