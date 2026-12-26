import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import request from "supertest";
import app from "../src/app.js";
import { configureVercelRuntime } from "../src/config/vercel.js";
import { createRateLimiter } from "../src/middleware/rateLimit.js";

function makeResponse() {
  return {
    headers: {},
    body: undefined,
    statusCode: 200,
    set(name, value) { this.headers[name] = value; return this; },
    status(statusCode) { this.statusCode = statusCode; return this; },
    json(body) { this.body = body; return this; },
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Vercel runtime configuration", () => {
  it("validates the function environment and trusts the configured proxy hop", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUST_PROXY_HOPS", "1");
    vi.stubEnv("MONGODB_URI", "mongodb+srv://unit.test/db");
    vi.stubEnv("JWT_SECRET", "test-only-secret");
    vi.stubEnv("CORS_ORIGINS", "https://app.example.test");
    vi.stubEnv("BACKEND_API_URL", "https://api.example.test");
    vi.stubEnv("MCP_SERVER_URL", "https://api.example.test/mcp");
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubEnv("AUTH_COOKIE_SAME_SITE", "none");

    const app = express();
    configureVercelRuntime(app);

    expect(app.get("trust proxy")).toBe(1);
  });

  it("rejects incomplete Vercel configuration", () => {
    vi.stubEnv("VERCEL", "1");
    expect(() => configureVercelRuntime(express())).toThrow("MONGODB_URI is required on Vercel");
  });

  it("lets the app start without Upstash credentials so requests can fail closed", () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("TRUST_PROXY_HOPS", "1");
    vi.stubEnv("MONGODB_URI", "mongodb+srv://unit.test/db");
    vi.stubEnv("JWT_SECRET", "test-only-secret");
    vi.stubEnv("CORS_ORIGINS", "https://app.example.test");
    vi.stubEnv("BACKEND_API_URL", "https://api.example.test");
    vi.stubEnv("MCP_SERVER_URL", "https://api.example.test/mcp");
    vi.stubEnv("MCP_ALLOWED_HOSTS", "api.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    vi.stubEnv("AUTH_COOKIE_SAME_SITE", "none");

    expect(() => configureVercelRuntime(express())).not.toThrow();
  });
});

describe("shared Vercel rate limiting", () => {
  it("uses atomic Upstash increments and returns 429 when a shared window is exceeded", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "preview");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubEnv("TEST_RATE_MAX", "1");
    let count = 0;
    const fetchMock = vi.fn(async (_url, options) => {
      const command = JSON.parse(options.body);
      expect(command[0]).toBe("EVAL");
      expect(command[2]).toBe("1");
      expect(options.headers.Authorization).toBe("Bearer test-token");
      count += 1;
      return { ok: true, json: async () => ({ result: count }) };
    });
    vi.stubGlobal("fetch", fetchMock);
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down" });
    const next = vi.fn();
    const firstResponse = makeResponse();
    const secondResponse = makeResponse();

    await middleware({ ip: "203.0.113.9" }, firstResponse, next);
    await middleware({ ip: "203.0.113.9" }, secondResponse, next);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(next).toHaveBeenCalledOnce();
    expect(secondResponse.statusCode).toBe(429);
    expect(secondResponse.headers["Retry-After"]).toBeTruthy();
  });

  it("fails closed with 503 when Upstash credentials are missing", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down" });
    const response = makeResponse();
    const next = vi.fn();

    await middleware({ ip: "203.0.113.9" }, response, next);

    expect(response.statusCode).toBe(503);
    expect(response.body).toEqual({ error: "Request protection is temporarily unavailable" });
    expect(next).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("applies the shared API limit before trying to connect to MongoDB", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "");

    const response = await request(app).get("/api/restaurants");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: "Request protection is temporarily unavailable" });
  });

  it("fails closed when the shared store is unavailable", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.example.test");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("store unavailable")));
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down" });
    const response = makeResponse();
    const next = vi.fn();

    await middleware({ ip: "203.0.113.9" }, response, next);

    expect(response.statusCode).toBe(503);
    expect(next).not.toHaveBeenCalled();
  });
});
