import { createHash } from "node:crypto";

function readPositiveInteger(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value > 0 ? value : fallback;
}

function getUpstashConfiguration() {
  const endpoint = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!endpoint || !token) throw new Error("Shared rate limiting is not configured");
  let parsed;
  try { parsed = new URL(endpoint); } catch { throw new Error("Shared rate limiting is not configured"); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Shared rate limiting is not configured");
  }
  return { endpoint: parsed.toString().replace(/\/$/, ""), token };
}

async function incrementSharedWindow({ scope, key, windowMs, now }) {
  const { endpoint, token } = getUpstashConfiguration();
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const ipHash = createHash("sha256").update(key).digest("hex");
  const environment = process.env.VERCEL_ENV ?? "local";
  const redisKey = `twiggy:rate:v1:${environment}:${scope}:${windowStart}:${ipHash}`;
  const script = "local count = redis.call('INCR', KEYS[1]); redis.call('PEXPIRE', KEYS[1], ARGV[1]); return count";
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", script, "1", redisKey, String(windowMs * 2)]),
    signal: AbortSignal.timeout(3_000),
  });
  if (!response.ok) throw new Error("Shared rate limiting is unavailable");
  const result = await response.json();
  const count = Number(result?.result);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Shared rate limiting is unavailable");
  return { count, resetAt: windowStart + windowMs };
}

export function createRateLimiter({ windowMsEnv, maxEnv, defaultWindowMs, defaultMax, error }) {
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
        entry = await incrementSharedWindow({ scope: maxEnv, key, windowMs, now });
      } catch {
        // Fail closed so an Upstash outage cannot silently disable production limits.
        return response.status(503).json({ error: "Request protection is temporarily unavailable" });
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
