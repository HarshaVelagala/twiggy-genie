import { afterEach, describe, expect, it, vi } from "vitest";
import { createMongoRateLimitStore } from "../src/services/rateLimitStore.js";

afterEach(() => vi.unstubAllEnvs());

function createModel(findOneAndUpdate = vi.fn().mockResolvedValue({ count: 1 })) {
  return {
    collection: { createIndexes: vi.fn().mockResolvedValue(["rate_limit_scope_client_window_unique", "rate_limit_expiry"]) },
    findOneAndUpdate,
  };
}

describe("MongoDB rate-limit counter store", () => {
  it("increments atomically and installs a TTL expiry index", async () => {
    const connect = vi.fn().mockResolvedValue(undefined);
    const model = createModel();
    const increment = createMongoRateLimitStore({ connect, model });

    const result = await increment({ scope: "AUTH_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 125_000 });

    expect(connect).toHaveBeenCalledOnce();
    expect(model.collection.createIndexes).toHaveBeenCalledWith([
      { key: { scope: 1, clientKeyHash: 1, windowStart: 1 }, unique: true, name: "rate_limit_scope_client_window_unique" },
      { key: { expiresAt: 1 }, expireAfterSeconds: 0, name: "rate_limit_expiry" },
    ]);
    expect(model.findOneAndUpdate).toHaveBeenCalledOnce();
    expect(connect.mock.invocationCallOrder[0]).toBeLessThan(model.collection.createIndexes.mock.invocationCallOrder[0]);
    expect(model.collection.createIndexes.mock.invocationCallOrder[0]).toBeLessThan(model.findOneAndUpdate.mock.invocationCallOrder[0]);
    const [filter, update, options] = model.findOneAndUpdate.mock.calls[0];
    expect(filter.scope).toMatch(/:AUTH_RATE_MAX$/);
    expect(filter.clientKeyHash).toMatch(/^[a-f0-9]{64}$/);
    expect(filter.windowStart).toBe(120_000);
    expect(update.$inc).toEqual({ count: 1 });
    expect(update.$setOnInsert.expiresAt).toEqual(new Date(240_000));
    expect(options).toEqual({ upsert: true, new: true });
    expect(result).toEqual({ count: 1, resetAt: 180_000 });
  });

  it("uses distinct counters for distinct expiry windows", async () => {
    const model = createModel();
    const increment = createMongoRateLimitStore({ connect: vi.fn(), model });

    await increment({ scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 59_999 });
    await increment({ scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 60_000 });

    const first = model.findOneAndUpdate.mock.calls[0];
    const second = model.findOneAndUpdate.mock.calls[1];
    expect(first[0].windowStart).not.toBe(second[0].windowStart);
    expect(first[0].clientKeyHash).toBe(second[0].clientKeyHash);
    expect(first[1].$setOnInsert.expiresAt).toEqual(new Date(120_000));
    expect(second[1].$setOnInsert.expiresAt).toEqual(new Date(180_000));
    expect(model.collection.createIndexes).toHaveBeenCalledOnce();
  });

  it("uses the same idempotent index definitions from independent cold stores", async () => {
    const model = createModel();
    const connect = vi.fn().mockResolvedValue(undefined);
    const firstStore = createMongoRateLimitStore({ connect, model });
    const secondStore = createMongoRateLimitStore({ connect, model });
    const args = { scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 125_000 };

    await Promise.all([firstStore(args), secondStore(args)]);

    expect(model.collection.createIndexes).toHaveBeenCalledTimes(2);
    expect(model.collection.createIndexes.mock.calls[0]).toEqual(model.collection.createIndexes.mock.calls[1]);
  });

  it("counts concurrent requests through one atomic update per request", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("TEST_RATE_MAX", "7");
    const counts = new Map();
    const findOneAndUpdate = vi.fn(async (filter, update) => {
      const counterKey = JSON.stringify(filter);
      const count = (counts.get(counterKey) ?? 0) + update.$inc.count;
      counts.set(counterKey, count);
      await Promise.resolve();
      return { count };
    });
    const model = createModel(findOneAndUpdate);
    const increment = createMongoRateLimitStore({ connect: vi.fn().mockResolvedValue(undefined), model });
    const { createRateLimiter } = await import("../src/middleware/rateLimit.js");
    const middleware = createRateLimiter({ windowMsEnv: "TEST_RATE_WINDOW", maxEnv: "TEST_RATE_MAX", defaultWindowMs: 60_000, defaultMax: 7, error: "Slow down", incrementCounter: increment });
    const forwarded = vi.fn();
    const responses = Array.from({ length: 25 }, () => ({ statusCode: 200, headers: {}, set(name, value) { this.headers[name] = value; }, status(code) { this.statusCode = code; return this; }, json() { return this; } }));

    await Promise.all(responses.map((response) => middleware({ ip: "203.0.113.10" }, response, forwarded)));

    expect(model.findOneAndUpdate).toHaveBeenCalledTimes(25);
    expect([...counts.values()]).toEqual([25]);
    expect(forwarded).toHaveBeenCalledTimes(7);
    expect(responses.filter(({ statusCode }) => statusCode === 429)).toHaveLength(18);
  });

  it("recovers a concurrent duplicate-key upsert by incrementing the winner", async () => {
    const duplicateKey = Object.assign(new Error("duplicate key"), { code: 11000 });
    const findOneAndUpdate = vi.fn()
      .mockRejectedValueOnce(duplicateKey)
      .mockResolvedValueOnce({ count: 2 });
    const model = createModel(findOneAndUpdate);
    const increment = createMongoRateLimitStore({ connect: vi.fn().mockResolvedValue(undefined), model });

    const result = await increment({ scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 125_000 });

    expect(findOneAndUpdate).toHaveBeenCalledTimes(2);
    expect(findOneAndUpdate.mock.calls[1][2]).toEqual({ new: true });
    expect(result.count).toBe(2);
  });

  it("rejects database connection and counter failures for fail-closed middleware handling", async () => {
    const connectionError = new Error("Atlas unavailable");
    const connect = vi.fn().mockRejectedValue(connectionError);
    const model = createModel();
    const increment = createMongoRateLimitStore({ connect, model });

    await expect(increment({ scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 125_000 })).rejects.toBe(connectionError);
    expect(model.collection.createIndexes).not.toHaveBeenCalled();
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();

    const counterError = new Error("MongoDB write failed");
    const failingModel = createModel(vi.fn().mockRejectedValue(counterError));
    const incrementFailing = createMongoRateLimitStore({ connect: vi.fn().mockResolvedValue(undefined), model: failingModel });
    await expect(incrementFailing({ scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 125_000 })).rejects.toBe(counterError);
  });

  it("does not increment when the TTL index cannot be created", async () => {
    const indexError = new Error("index creation failed");
    const model = createModel();
    model.collection.createIndexes.mockRejectedValue(indexError);
    const increment = createMongoRateLimitStore({ connect: vi.fn().mockResolvedValue(undefined), model });

    await expect(increment({ scope: "API_RATE_MAX", key: "203.0.113.10", windowMs: 60_000, now: 125_000 })).rejects.toBe(indexError);
    expect(model.findOneAndUpdate).not.toHaveBeenCalled();
  });
});
