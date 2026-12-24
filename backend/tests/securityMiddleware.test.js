import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import { createRateLimiter } from "../src/middleware/rateLimit.js";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("API security middleware", () => {
  it("sets browser security headers", async () => {
    const response = await request(app).get("/health");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["content-security-policy"]).toContain("default-src 'none'");
  });
  it("does not grant CORS access to an unconfigured origin", async () => {
    const response = await request(app).get("/health").set("Origin", "https://untrusted.invalid");
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("enables credentialed CORS only for a configured exact origin", async () => {
    vi.stubEnv("CORS_ORIGINS", "http://localhost:5187, https://admin.example.test ");
    const allowed = await request(app).get("/health").set("Origin", "http://localhost:5187");
    const lookalike = await request(app).get("/health").set("Origin", "http://localhost:5187.attacker.invalid");
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:5187");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
    expect(lookalike.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("allows the cookie-only login and CSRF headers on trusted-origin preflight", async () => {
    vi.stubEnv("CORS_ORIGINS", "http://localhost:5187");
    const response = await request(app).options("/api/auth/login")
      .set("Origin", "http://localhost:5187")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type,x-csrf-token");
    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5187");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
    const allowedHeaders = response.headers["access-control-allow-headers"].toLowerCase();
    expect(allowedHeaders).toContain("content-type");
    expect(allowedHeaders).toContain("x-csrf-token");
  });
  it("allows checkout preview and confirmation headers on a trusted-origin preflight", async () => {
    vi.stubEnv("CORS_ORIGINS", "https://shop.example.test");
    const response = await request(app).options("/api/orders")
      .set("Origin", "https://shop.example.test")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type,x-checkout-preview,x-checkout-confirmed");
    expect(response.status).toBe(204);
    const allowedHeaders = response.headers["access-control-allow-headers"].toLowerCase();
    expect(allowedHeaders).toContain("x-checkout-preview");
    expect(allowedHeaders).toContain("x-checkout-confirmed");
  });
  it("includes credentialed CORS headers on unauthenticated API errors", async () => {
    vi.stubEnv("CORS_ORIGINS", "http://localhost:5187");
    const response = await request(app).get("/api/auth/me").set("Origin", "http://localhost:5187");
    expect(response.status).toBe(401);
    expect(response.headers["access-control-allow-origin"]).toBe("http://localhost:5187");
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });
  it("returns 429 with Retry-After after the configured request limit", () => {
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 1, error: "Slow down" });
    const response = { set: vi.fn(), status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() };
    const next = vi.fn(); const req = { ip: "unique-rate-test-ip" };
    middleware(req, response, next);
    middleware(req, response, next);
    expect(next).toHaveBeenCalledOnce();
    expect(response.status).toHaveBeenCalledWith(429);
    expect(response.set).toHaveBeenCalledWith("Retry-After", expect.any(String));
  });
});
