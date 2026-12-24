import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import dotenv from "dotenv";
import { createMcpHttpServer } from "./server.js";

const directory = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: resolve(directory, "../.env"), quiet: true });

const port = Number(process.env.PORT ?? 3001);
const backendUrl = process.env.BACKEND_API_URL;
const production = process.env.NODE_ENV === "production";
const allowedHosts = (process.env.MCP_ALLOWED_HOSTS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
const allowedOrigins = (process.env.MCP_ALLOWED_ORIGINS ?? "").split(",").map((value) => value.trim()).filter(Boolean);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("PORT must be a valid TCP port");
if (!backendUrl) throw new Error("BACKEND_API_URL is required");
if (production && allowedHosts.length === 0) throw new Error("MCP_ALLOWED_HOSTS is required in production");
const server = createMcpHttpServer({ backendUrl, allowedHosts, allowedOrigins });
server.listen(port, "0.0.0.0", () => console.info(`Twiggy Genie MCP server listening on port ${port}`));
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.close(() => process.exit(0)));
