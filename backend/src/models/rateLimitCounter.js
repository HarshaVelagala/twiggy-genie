import mongoose from "mongoose";

const rateLimitCounterSchema = new mongoose.Schema({
  scope: { type: String, required: true },
  clientKeyHash: { type: String, required: true },
  windowStart: { type: Number, required: true },
  count: { type: Number, required: true, min: 1 },
  expiresAt: { type: Date, required: true },
}, {
  collection: "rate_limit_counters",
  autoIndex: false,
  versionKey: false,
});

rateLimitCounterSchema.index(
  { scope: 1, clientKeyHash: 1, windowStart: 1 },
  { unique: true, name: "rate_limit_scope_client_window_unique" },
);
rateLimitCounterSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0, name: "rate_limit_expiry" },
);

const RateLimitCounter = mongoose.models.RateLimitCounter
  ?? mongoose.model("RateLimitCounter", rateLimitCounterSchema);

export default RateLimitCounter;
