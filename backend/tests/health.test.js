import { describe, expect, it, vi } from "vitest";
import request from "supertest";
import app from "../src/app.js";
import mongoose from "mongoose";

describe("GET /health", () => {
  it("reports that the backend is healthy", async () => {
    const response = await request(app).get("/health");

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: "ok" });
  });
});

describe("GET /health/database", () => {
  it("reports an unavailable database when disconnected", async () => {
    const response = await request(app).get("/health/database");

    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      status: "error",
      database: "disconnected",
    });
  });

  it("reports database connectivity after a successful ping", async () => {
    const ping = vi.fn().mockResolvedValue({});
    const originalReadyState = mongoose.connection.readyState;
    const originalDb = mongoose.connection.db;
    mongoose.connection.readyState = 1;
    mongoose.connection.db = { admin: () => ({ ping }) };

    try {
      const response = await request(app).get("/health/database");

      expect(response.status).toBe(200);
      expect(response.body).toEqual({ status: "ok", database: "connected" });
      expect(ping).toHaveBeenCalledOnce();
    } finally {
      mongoose.connection.readyState = originalReadyState;
      mongoose.connection.db = originalDb;
    }
  });
});
