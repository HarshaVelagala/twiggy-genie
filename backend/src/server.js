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

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`Backend received ${signal}; closing the HTTP server`);

  const forceExitTimer = setTimeout(() => {
    console.error("Graceful shutdown timed out");
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref();

  server.close(async (closeError) => {
    clearTimeout(forceExitTimer);
    if (closeError) {
      console.error(`HTTP server shutdown failed: ${closeError.name ?? "Error"}`);
      process.exitCode = 1;
    }
    try {
      await mongoose.disconnect();
      console.info("MongoDB connection closed");
    } catch (error) {
      console.error(`MongoDB shutdown failed: ${error?.name ?? "Error"}`);
      process.exitCode = 1;
    }
  });
}

try {
  validateProductionEnvironment();
  const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) {
    throw configurationError("TRUST_PROXY_HOPS must be a non-negative integer");
  }
  const port = getPort();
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
  console.info(`Twiggy Genie backend listening on 0.0.0.0:${port}`);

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
