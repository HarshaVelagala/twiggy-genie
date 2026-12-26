import { incrementRateLimitCounter } from "../services/rateLimitStore.js";

function readPositiveInteger(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

export function createRateLimiter({ windowMsEnv, maxEnv, defaultWindowMs, defaultMax, error, incrementCounter = incrementRateLimitCounter }) {
  const windows = new Map();
  let lastCleanup = 0;
  return async (request, response, next) => {
    const now = Date.now();
    const windowMs = readPositiveInteger(windowMsEnv, defaultWindowMs);
    const max = readPositiveInteger(maxEnv, defaultMax);
    const key = request.ip ?? request.socket?.remoteAddress ?? "unknown";

    if (process.env.VERCEL === "1") {
      let entry;
      try {
        entry = await incrementCounter({ scope: maxEnv, key, windowMs, now });
      } catch (error) {
        console.error(`MongoDB rate limiting unavailable: ${error?.name ?? "Error"}`);
        return response.status(503).json({ error: "Rate limiting is temporarily unavailable" });
      }
      if (entry.count > max) {
        response.set("Retry-After", String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
        return response.status(429).json({ error });
      }
      return next();
    }

    let entry = windows.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      windows.set(key, entry);
    }
    entry.count += 1;
    if (now - lastCleanup > windowMs || windows.size > 10000) {
      for (const [entryKey, value] of windows) if (now >= value.resetAt) windows.delete(entryKey);
      while (windows.size > 10000) windows.delete(windows.keys().next().value);
      lastCleanup = now;
    }
    if (entry.count > max) {
      response.set("Retry-After", String(Math.max(1, Math.ceil((entry.resetAt - now) / 1000))));
      return response.status(429).json({ error });
    }
    return next();
  };
}

export const apiRateLimit = createRateLimiter({ windowMsEnv: "API_RATE_WINDOW_MS", maxEnv: "API_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 300, error: "Too many requests. Please try again shortly." });
export const authRateLimit = createRateLimiter({ windowMsEnv: "AUTH_RATE_WINDOW_MS", maxEnv: "AUTH_RATE_MAX", defaultWindowMs: 15 * 60_000, defaultMax: 10, error: "Too many sign-in attempts. Please try again later." });
export const aiRateLimit = createRateLimiter({ windowMsEnv: "AI_RATE_WINDOW_MS", maxEnv: "AI_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 10, error: "Too many recommendation requests. Please try again shortly." });
