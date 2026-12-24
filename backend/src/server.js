import dotenv from "dotenv";
import mongoose from "mongoose";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  classifyMongoConnectionError,
  connectToDatabase,
  getMongoConnectionErrorCodes,
} from "./config/database.js";
import { getAuthCookieOptions, getTrustedOrigins } from "./config/security.js";
import { closeServiceResources } from "./services/shutdown.js";

const backendEnvPath = resolve(dirname(fileURLToPath(import.meta.url)), "../.env");
dotenv.config({ path: backendEnvPath });

function configurationError(message) {
  const error = new Error(message);
  error.name = "ConfigurationError";
  return error;
}

function validateProductionEnvironment() {
  const nodeEnv = process.env.NODE_ENV;
  if (nodeEnv && !["development", "test", "production"].includes(nodeEnv)) {
    throw configurationError("NODE_ENV must be development, test, or production");
  }

  let trustedOrigins;
  try {
    trustedOrigins = [...getTrustedOrigins()];
  } catch {
    throw configurationError("CORS_ORIGINS must contain exact HTTP(S) origins without paths");
  }

  try {
    getAuthCookieOptions();
  } catch (error) {
    throw configurationError(error.message);
  }

  if (nodeEnv !== "production") return;

  for (const name of ["MONGODB_URI", "JWT_SECRET", "CORS_ORIGINS"]) {
    if (!process.env[name]?.trim()) {
      throw configurationError(`${name} is required when NODE_ENV=production`);
    }
  }

  if (trustedOrigins.length === 0) {
    throw configurationError("CORS_ORIGINS must contain at least one HTTPS frontend origin in production");
  }
  if (trustedOrigins.some((origin) => new URL(origin).protocol !== "https:")) {
    throw configurationError("CORS_ORIGINS entries must use HTTPS in production");
  }
  if (process.env.AUTH_COOKIE_SAME_SITE?.toLowerCase() !== "none") {
    throw configurationError("AUTH_COOKIE_SAME_SITE=none is required for the cross-site Vercel frontend");
  }
}

function getPort() {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw configurationError("PORT must be an integer between 1 and 65535");
  }
  return port;
}

let server;
let shuttingDown = false;
let databaseConnected = false;

function validateCombinedServiceConfiguration(port) {
  const production = process.env.NODE_ENV === "production";
  const defaultBackendUrl = `http://127.0.0.1:${port}`;
  const backendUrl = process.env.BACKEND_API_URL?.trim() || (production ? "" : defaultBackendUrl);
  const mcpUrl = process.env.MCP_SERVER_URL?.trim() || (production ? "" : `${backendUrl || defaultBackendUrl}/mcp`);
  if (!backendUrl) throw configurationError("BACKEND_API_URL is required when NODE_ENV=production");
  if (!mcpUrl) throw configurationError("MCP_SERVER_URL is required when NODE_ENV=production");

  let backend;
  let mcp;
  try { backend = new URL(backendUrl); } catch { throw configurationError("BACKEND_API_URL must be a valid backend origin"); }
  try { mcp = new URL(mcpUrl); } catch { throw configurationError("MCP_SERVER_URL must point to the mounted /mcp endpoint"); }
  if (!["http:", "https:"].includes(backend.protocol) || backend.origin !== backendUrl || backend.pathname !== "/" || backend.search || backend.hash || backend.username || backend.password) {
    throw configurationError("BACKEND_API_URL must be an HTTP(S) origin without credentials, path, query, or fragment");
  }
  if (!["http:", "https:"].includes(mcp.protocol) || mcp.pathname !== "/mcp" || mcp.search || mcp.hash || mcp.username || mcp.password) {
    throw configurationError("MCP_SERVER_URL must point directly to /mcp without credentials, query, or fragment");
  }
  if (production && mcp.origin !== backend.origin) throw configurationError("MCP_SERVER_URL and BACKEND_API_URL must use the same service origin in production");

  const allowedHosts = (process.env.MCP_ALLOWED_HOSTS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (production && allowedHosts.length === 0) throw configurationError("MCP_ALLOWED_HOSTS is required in production");
  if (production && !allowedHosts.includes(mcp.host)) {
    throw configurationError("MCP_ALLOWED_HOSTS must include the MCP_SERVER_URL host");
  }
  process.env.BACKEND_API_URL = backend.origin;
  process.env.MCP_SERVER_URL = mcp.toString();
}

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Combined service received ${signal}; closing MCP transports, HTTP server, and MongoDB`);

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  try {
    const { closeMcpTransports } = await import("./app.js");
    await closeServiceResources({
      closeMcpTransports,
      server,
      disconnectDatabase: () => mongoose.disconnect(),
    });
    console.info("MongoDB connection closed");
  } catch (error) {
    console.error(`Service shutdown failed: ${error?.name ?? "Error"}`);
    process.exitCode = 1;
  }
  clearTimeout(forceExitTimer);
}

try {
  validateProductionEnvironment();
  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw configurationError("TRUST_PROXY_HOPS must be a non-negative integer");
  }
  const port = getPort();
  validateCombinedServiceConfiguration(port);
  const { default: app } = await import("./app.js");
  app.set("trust proxy", trustProxyHops);

  await connectToDatabase();
  databaseConnected = true;
  server = app.listen(port, "0.0.0.0");
  await new Promise((resolveListen, rejectListen) => {
    const onError = (error) => rejectListen(error);
    server.once("error", onError);
    server.once("listening", () => {
      server.removeListener("error", onError);
      resolveListen();
    });
  });
  server.on("error", (error) => {
    console.error(`HTTP server error: ${error?.name ?? "Error"}`);
    process.exitCode = 1;
    shutdown("server error");
  });
  console.info(`Twiggy Genie combined backend and MCP service listening on 0.0.0.0:${port}`);

  process.once("SIGTERM", () => shutdown("SIGTERM"));
  process.once("SIGINT", () => shutdown("SIGINT"));
} catch (error) {
  if (error?.name === "ConfigurationError") {
    console.error(`Backend startup configuration error: ${error.message}`);
  } else if (!databaseConnected) {
    console.error("Backend startup failed: Unable to connect to MongoDB");
    console.error(
      `MongoDB connection error category: ${classifyMongoConnectionError(error)}`,
    );
    const errorCodes = getMongoConnectionErrorCodes(error);
    console.error(
      `MongoDB driver error codes: ${errorCodes.join(" -> ") || "unavailable"}`,
    );
  } else {
    console.error(`HTTP server startup failed: ${error?.name ?? "Error"}`);
  }
  await mongoose.disconnect().catch(() => {});
  process.exitCode = 1;
}
