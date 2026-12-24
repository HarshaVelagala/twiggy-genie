const authCookieName = "twiggy_genie_auth";
const csrfCookieName = "twiggy_genie_csrf";

export function getTrustedOrigins() {
  const configured = process.env.CORS_ORIGINS ?? (process.env.NODE_ENV === "production" ? "" : "http://localhost:5173");
  return new Set(configured.split(",").map((entry) => entry.trim()).filter(Boolean).map((origin) => {
    let parsed;
    try { parsed = new URL(origin); } catch { throw new Error(`Invalid CORS origin: ${origin}`); }
    if (!["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin || parsed.username || parsed.password) {
      throw new Error(`CORS origins must be exact HTTP(S) origins without paths: ${origin}`);
    }
    return origin;
  }));
}

export function getAuthCookieOptions({ clear = false } = {}) {
  const sameSite = (process.env.AUTH_COOKIE_SAME_SITE ?? "lax").toLowerCase();
  if (!["strict", "lax", "none"].includes(sameSite)) throw new Error("AUTH_COOKIE_SAME_SITE must be strict, lax, or none");
  const secure = process.env.NODE_ENV === "production" || process.env.AUTH_COOKIE_SECURE === "true";
  if (sameSite === "none" && !secure) throw new Error("SameSite=None cookies require AUTH_COOKIE_SECURE=true or production mode");
  const options = {
    httpOnly: true,
    secure,
    sameSite,
    path: "/",
    ...(process.env.AUTH_COOKIE_DOMAIN ? { domain: process.env.AUTH_COOKIE_DOMAIN } : {}),
  };
  return clear ? options : { ...options, maxAge: 7 * 24 * 60 * 60 * 1000 };
}

export function getCsrfCookieOptions({ clear = false } = {}) {
  const { httpOnly: _httpOnly, ...options } = getAuthCookieOptions({ clear });
  return { ...options, httpOnly: false };
}

export const cookieNames = Object.freeze({ auth: authCookieName, csrf: csrfCookieName });
