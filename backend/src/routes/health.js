import { Router } from "express";
import mongoose from "mongoose";

const router = Router();

router.get("/database", async (_request, response) => {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return response
      .status(503)
      .json({ status: "error", database: "disconnected" });
  }

  try {
    await mongoose.connection.db.admin().ping();
    return response.status(200).json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error(`MongoDB health check failed: ${error.name}`);
    return response
      .status(503)
      .json({ status: "error", database: "unavailable" });
  }
});

export default router;
