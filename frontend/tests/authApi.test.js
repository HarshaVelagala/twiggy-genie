import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest, normalizeApiBaseUrl, setSessionCsrfToken } from "../src/services/api.js";
import { clearLegacyStoredToken, loginWithCookie, logoutSession, restoreSession } from "../src/services/authApi.js";
import { getAdminRouteAccess, getRouteAccess } from "../src/utils/routeAccess.js";

afterEach(() => {
  setSessionCsrfToken("");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
function response(body = {}) { return { ok: true, headers: new Headers({ "content-type": "application/json" }), json: async () => body }; }

describe("cookie-based frontend API authentication", () => {
  it("normalizes API origins with or without a trailing /api path", () => {
    expect(normalizeApiBaseUrl("https://backend.example.test/")).toBe("https://backend.example.test");
    expect(normalizeApiBaseUrl("https://backend.example.test/api/")).toBe("https://backend.example.test");
  });

  it("removes the obsolete stored token without reading it", () => {
    const removeItem = vi.fn();
    vi.stubGlobal("localStorage", { removeItem });
    clearLegacyStoredToken();
    expect(removeItem).toHaveBeenCalledWith("twiggy-genie-token");
  });
  it("restores the session through /api/auth/me with credentials and no bearer token", async () => {
    const fetch = vi.fn().mockResolvedValue(response({ user: { id: "u1", role: "customer" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(restoreSession()).resolves.toEqual({ user: { id: "u1", role: "customer" } });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/auth/me"), expect.objectContaining({ credentials: "include" }));
    expect(fetch.mock.calls[0][1].headers.has("Authorization")).toBe(false);
  });
  it("requests cookie-only login without exposing a JWT response", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ csrfToken: "csrf", user: { id: "u1" } }))
      .mockResolvedValueOnce(response({ user: { id: "u1", role: "customer" } }));
    vi.stubGlobal("fetch", fetch);
    const result = await loginWithCookie({ email: "customer@example.com", password: "pass" });
    expect(result).not.toHaveProperty("token");
    expect(result.user).toMatchObject({ id: "u1", role: "customer" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[0][1].credentials).toBe("include");
    expect(fetch.mock.calls[0][1].headers.get("X-Twiggy-Auth-Transport")).toBe("cookie");
    expect(fetch.mock.calls[0][1].headers.has("Authorization")).toBe(false);
    expect(fetch.mock.calls[1][0]).toContain("/api/auth/me");
  });
  it.each(["POST", "PATCH", "PUT", "DELETE"]) ("sends the readable CSRF cookie in a %s request", async (method) => {
    vi.stubGlobal("document", { cookie: "theme=dark; twiggy_genie_csrf=csrf%2Dsecret" });
    const fetch = vi.fn().mockResolvedValue(response());
    vi.stubGlobal("fetch", fetch);
    await apiRequest("/api/test", { method });
    expect(fetch.mock.calls[0][1].headers.get("X-CSRF-Token")).toBe("csrf-secret");
    expect(fetch.mock.calls[0][1].credentials).toBe("include");
  });
  it("does not send a CSRF header on safe requests or without the CSRF cookie", async () => {
    const fetch = vi.fn().mockResolvedValue(response());
    vi.stubGlobal("fetch", fetch);
    await apiRequest("/api/test");
    expect(fetch.mock.calls[0][1].headers.has("X-CSRF-Token")).toBe(false);
    vi.stubGlobal("document", { cookie: "" });
    await apiRequest("/api/test", { method: "POST", body: "{}" });
    expect(fetch.mock.calls[1][1].headers.has("X-CSRF-Token")).toBe(false);
  });
  it("uses the authenticated session CSRF token when a cross-origin frontend cannot read the cookie", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response({ user: { id: "u1" }, csrfToken: "session-csrf" }))
      .mockResolvedValueOnce(response({ ok: true }));
    vi.stubGlobal("fetch", fetch);
    await restoreSession();
    await apiRequest("/api/genie/mcp", { method: "POST", body: "{}" });
    expect(fetch.mock.calls[1][1].headers.get("X-CSRF-Token")).toBe("session-csrf");
  });
  it("uses the logout endpoint with cookie credentials and CSRF protection", async () => {
    vi.stubGlobal("document", { cookie: "twiggy_genie_csrf=logout-token" });
    const fetch = vi.fn().mockResolvedValue(response({ message: "Signed out" }));
    vi.stubGlobal("fetch", fetch);
    await logoutSession();
    expect(fetch.mock.calls[0][1].headers.get("X-CSRF-Token")).toBe("logout-token");
    expect(fetch.mock.calls[0][1].credentials).toBe("include");
  });
});

describe("protected route access decisions", () => {
  it("keeps routes loading until session restoration finishes", () => {
    expect(getRouteAccess({ user: null, loading: true })).toBe("loading");
    expect(getAdminRouteAccess({ user: null, loading: true })).toBe("loading");
  });
  it("allows signed-in customers on protected routes but not admin routes", () => {
    const user = { id: "u1", role: "customer" };
    expect(getRouteAccess({ user, loading: false })).toBe("allowed");
    expect(getAdminRouteAccess({ user, loading: false })).toBe("forbidden");
  });
  it("allows administrators on protected and admin routes", () => {
    const user = { id: "u2", role: "admin" };
    expect(getRouteAccess({ user, loading: false })).toBe("allowed");
    expect(getAdminRouteAccess({ user, loading: false })).toBe("allowed");
  });
});
