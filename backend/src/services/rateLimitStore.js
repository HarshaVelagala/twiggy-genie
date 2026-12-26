import { createHash } from "node:crypto";
import RateLimitCounter from "../models/rateLimitCounter.js";
import { connectToDatabase } from "../config/database.js";

const windowExpiryMs = (windowStart, windowMs) => windowStart + (windowMs * 2);

export function createMongoRateLimitStore({ connect = connectToDatabase, model = RateLimitCounter } = {}) {
  let indexesPromise;

  async function ensureIndexes() {
    if (!indexesPromise) {
      indexesPromise = model.collection.createIndexes([
        {
          key: { scope: 1, clientKeyHash: 1, windowStart: 1 },
          unique: true,
          name: "rate_limit_scope_client_window_unique",
        },
        {
          key: { expiresAt: 1 },
          expireAfterSeconds: 0,
          name: "rate_limit_expiry",
        },
      ]).catch((error) => {
        indexesPromise = undefined;
        throw error;
      });
    }
    return indexesPromise;
  }

  return async function incrementRateLimitCounter({ scope, key, windowMs, now = Date.now() }) {
    await connect();
    await ensureIndexes();

    const windowStart = Math.floor(now / windowMs) * windowMs;
    const environment = process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "default";
    const counterScope = `${environment}:${scope}`;
    const clientKeyHash = createHash("sha256").update(key).digest("hex");
    const filter = { scope: counterScope, clientKeyHash, windowStart };
    const update = {
      $inc: { count: 1 },
      $setOnInsert: { expiresAt: new Date(windowExpiryMs(windowStart, windowMs)) },
    };
    let counter;
    try {
      counter = await model.findOneAndUpdate(filter, update, {
        upsert: true,
        new: true,
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
      // A concurrent first request may win the compound-index upsert. Retry as
      // an update; if the counter disappeared, fail closed at the middleware.
      counter = await model.findOneAndUpdate(filter, { $inc: { count: 1 } }, { new: true });
      if (!counter) throw error;
    }

    if (!Number.isSafeInteger(counter?.count) || counter.count < 1) {
      throw new Error("MongoDB rate-limit counter returned an invalid count");
    }
    return { count: counter.count, resetAt: windowStart + windowMs };
  };
}

export const incrementRateLimitCounter = createMongoRateLimitStore();
