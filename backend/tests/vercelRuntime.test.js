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

function setVercelEnvironment() {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("TRUST_PROXY_HOPS", "1");
  vi.stubEnv("MONGODB_URI", "mongodb+srv://unit.test/db");
  vi.stubEnv("JWT_SECRET", "test-only-secret");
  vi.stubEnv("CORS_ORIGINS", "https://app.example.test");
  vi.stubEnv("BACKEND_API_URL", "https://api.example.test");
  vi.stubEnv("MCP_SERVER_URL", "https://api.example.test/mcp");
  vi.stubEnv("MCP_ALLOWED_HOSTS", "api.example.test");
  vi.stubEnv("AUTH_COOKIE_SAME_SITE", "none");
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Vercel runtime configuration", () => {
  it("validates the function environment and trusts the configured proxy hop", () => {
    setVercelEnvironment();
    const app = express();

    configureVercelRuntime(app);

    expect(app.get("trust proxy")).toBe(1);
  });

  it("rejects incomplete Vercel configuration", () => {
    vi.stubEnv("VERCEL", "1");
    expect(() => configureVercelRuntime(express())).toThrow("MONGODB_URI is required on Vercel");
  });
});

describe("MongoDB-backed Vercel rate limiting", () => {
  it("uses the configured scope and maximum from the shared counter", async () => {
    setVercelEnvironment();
    vi.stubEnv("TEST_RATE_MAX", "1");
    const incrementCounter = vi.fn()
      .mockResolvedValueOnce({ count: 1, resetAt: Date.now() + 60_000 })
      .mockResolvedValueOnce({ count: 2, resetAt: Date.now() + 60_000 });
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down", incrementCounter });
    const next = vi.fn();
    const firstResponse = makeResponse();
    const secondResponse = makeResponse();

    await middleware({ ip: "203.0.113.9" }, firstResponse, next);
    await middleware({ ip: "203.0.113.9" }, secondResponse, next);

    expect(incrementCounter).toHaveBeenCalledTimes(2);
    expect(incrementCounter).toHaveBeenCalledWith(expect.objectContaining({ scope: "TEST_RATE_MAX", key: "203.0.113.9", windowMs: 60_000 }));
    expect(next).toHaveBeenCalledOnce();
    expect(secondResponse.statusCode).toBe(429);
    expect(secondResponse.headers["Retry-After"]).toBeTruthy();
  });

  it("fails closed with 503 when MongoDB configuration is missing", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("MONGODB_URI", "");
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down" });
    const response = makeResponse();
    const next = vi.fn();

    await middleware({ ip: "203.0.113.9" }, response, next);

    expect(response.statusCode).toBe(503);
    expect(response.body).toEqual({ error: "Rate limiting is temporarily unavailable" });
    expect(next).not.toHaveBeenCalled();
  });

  it("applies the shared API limit before the database-backed route", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("MONGODB_URI", "");

    const response = await request(app).get("/api/restaurants");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ error: "Rate limiting is temporarily unavailable" });
  });

  it("fails closed when MongoDB operations fail", async () => {
    setVercelEnvironment();
    const incrementCounter = vi.fn().mockRejectedValue(new Error("database unavailable"));
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down", incrementCounter });
    const response = makeResponse();
    const next = vi.fn();

    await middleware({ ip: "203.0.113.9" }, response, next);

    expect(response.statusCode).toBe(503);
    expect(response.body).toEqual({ error: "Rate limiting is temporarily unavailable" });
    expect(next).not.toHaveBeenCalled();
  });
});
