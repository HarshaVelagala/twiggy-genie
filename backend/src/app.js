import express from "express";
import cors from "cors";
import { apiRateLimit } from "./middleware/rateLimit.js";
import { getTrustedOrigins } from "./config/security.js";
import healthRoutes from "./routes/health.js";
import authRoutes from "./routes/auth.js";
import userRoutes from "./routes/users.js";
import restaurantRoutes from "./routes/restaurants.js";
import dishRoutes from "./routes/dishes.js";
import aiRoutes from "./routes/ai.js";
import cartRoutes from "./routes/cart.js";
import orderRoutes from "./routes/orders.js";
import adminRoutes from "./routes/admin.js";

const app = express();

app.use(cors({
  origin(origin, callback) {
    try {
      const trustedOrigins = getTrustedOrigins();
      callback(null, !origin || trustedOrigins.has(origin));
    } catch (error) {
      callback(error);
    }
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization", "Idempotency-Key", "X-CSRF-Token", "X-Twiggy-Auth-Transport"],
}));
app.use((_request, response, next) => {
  response.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
    ...(process.env.NODE_ENV === "production" ? { "Strict-Transport-Security": "max-age=31536000; includeSubDomains" } : {}),
  });
  next();
});
app.use(express.json({ limit: "64kb" }));
app.use("/api", apiRateLimit);

app.get("/health", (_request, response) => {
  response.status(200).json({ status: "ok" });
});

app.use("/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/dishes", dishRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/admin", adminRoutes);

app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && "body" in error) {
    return response.status(400).json({ error: "Invalid JSON request body" });
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return response.status(400).json({ error: "Invalid request details" });
  }
  console.error(`API request failed: ${error?.name ?? "Error"}`);
  return response.status(500).json({ error: "Internal server error" });
});

export default app;
