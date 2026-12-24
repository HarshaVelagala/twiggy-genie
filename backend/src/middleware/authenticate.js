import jwt from "jsonwebtoken";
import { timingSafeEqual } from "node:crypto";
import { cookieNames, getTrustedOrigins } from "../config/security.js";

function readCookie(request, name) {
  const matches = (request.headers.cookie ?? "").split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
  if (matches.length !== 1) return null;
  try { return decodeURIComponent(matches[0].slice(name.length + 1)); } catch { return null; }
}
export function getCsrfCookieToken(request) { return readCookie(request, cookieNames.csrf); }
export function hasCookie(request, name) {
  return (request.headers.cookie ?? "").split(";").some((part) => part.trim().startsWith(`${name}=`));
}

export function validateCookieCsrf(request) {
  const origin = request.get("origin");
  if (!origin || !getTrustedOrigins().has(origin)) return "Untrusted request origin";
  const cookieToken = readCookie(request, cookieNames.csrf);
  const headerToken = request.get("x-csrf-token");
  if (!cookieToken || !headerToken || cookieToken.length > 256 || headerToken.length > 256) return "CSRF validation failed";
  const cookieBytes = Buffer.from(cookieToken);
  const headerBytes = Buffer.from(headerToken);
  if (cookieBytes.length !== headerBytes.length || !timingSafeEqual(cookieBytes, headerBytes)) return "CSRF validation failed";
  return null;
}

export default function authenticate(request, response, next) {
  const authorization = request.get("authorization");
  const [scheme, token, ...extra] = authorization?.split(" ") ?? [];
  let authToken;
  if (authorization !== undefined) {
    if (scheme !== "Bearer" || !token || extra.length > 0) return response.status(401).json({ error: "Authentication required" });
    authToken = token;
    request.authMethod = "bearer";
  } else {
    authToken = readCookie(request, cookieNames.auth);
    if (!authToken) return response.status(401).json({ error: "Authentication required" });
    request.authMethod = "cookie";
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    return next(new Error("JWT_SECRET is not configured"));
  }

  try {
    const payload = jwt.verify(authToken, secret);
    if (typeof payload !== "object" || typeof payload.sub !== "string") {
      return response.status(401).json({ error: "Invalid or expired token" });
    }
    request.userId = payload.sub;
    request.authToken = authToken;
    if (request.authMethod === "cookie" && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
      const csrfError = validateCookieCsrf(request);
      if (csrfError) return response.status(403).json({ error: csrfError });
    }
    return next();
  } catch {
    return response.status(401).json({ error: "Invalid or expired token" });
  }
}

export async function requireAdmin(request, response, next) {
  try {
    const { default: User } = await import("../models/user.js");
    const user = await User.findById(request.userId).select("role");
    if (!user) return response.status(401).json({ error: "Authentication required" });
    if (user.role !== "admin") return response.status(403).json({ error: "Administrator access required" });
    request.userRole = user.role;
    return next();
  } catch (error) { return next(error); }
}
