import { describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import {
  classifyMongoConnectionError,
  connectToDatabase,
  getMongoConnectionErrorCodes,
} from "../src/config/database.js";

describe("classifyMongoConnectionError", () => {
  it.each([
    [{ code: 18, message: "Authentication failed" }, "authentication"],
    [{ code: "ENOTFOUND", message: "DNS lookup failed" }, "DNS"],
    [{ code: "ECONNREFUSED", message: "Connection refused" }, "network"],
    [{ name: "MongoNetworkTimeoutError", message: "operation timed out" }, "timeout"],
  ])("classifies %s as %s", (error, category) => {
    expect(classifyMongoConnectionError(error)).toBe(category);
  });

  it("finds DNS failures nested in a server-selection error", () => {
    const error = {
      name: "MongooseServerSelectionError",
      reason: {
        servers: new Map([
          ["atlas.example", { error: { code: "EAI_AGAIN", message: "lookup failed" } }],
        ]),
      },
    };

    expect(classifyMongoConnectionError(error)).toBe("DNS");
  });

  it("does not mistake an authentication failure mentioning SRV for DNS", () => {
    const error = {
      code: 18,
      message: "Authentication failed during querySrv connection",
    };

    expect(classifyMongoConnectionError(error)).toBe("authentication");
  });

  it("prefers a nested TLS error over DNS wording in a wrapper message", () => {
    const error = {
      name: "MongooseServerSelectionError",
      message: "Unable to select server after DNS lookup",
      cause: {
        code: "ERR_TLS_CERT_ALTNAME_INVALID",
        message: "TLS certificate validation failed",
      },
    };

    expect(classifyMongoConnectionError(error)).toBe("TLS");
  });

  it("recognizes certificate failures even without a TLS error code", () => {
    const error = {
      message: "DNS settings were checked",
      cause: { message: "certificate verify failed" },
    };

    expect(classifyMongoConnectionError(error)).toBe("TLS");
  });

  it("does not classify DNS from message text without a DNS error code", () => {
    const error = new Error("An unrelated error occurred during DNS setup");

    expect(classifyMongoConnectionError(error)).toBe("unknown");
  });

  it("classifies SRV resolver timeouts as DNS errors", () => {
    const error = {
      syscall: "querySrv",
      code: "ETIMEDOUT",
      message: "resolver request timed out",
    };

    expect(classifyMongoConnectionError(error)).toBe("DNS");
  });

  it("does not include error details in its classification", () => {
    const error = new Error(
      "Authentication failed for mongodb+srv://user:secret@example.test",
    );

    expect(classifyMongoConnectionError(error)).toBe("authentication");
  });

  it("reports only allowlisted codes from nested errors", () => {
    const error = new Error(
      "mongodb+srv://user:secret@example.test failed",
      { cause: { code: "ERR_TLS_CERT_ALTNAME_INVALID" } },
    );

    expect(getMongoConnectionErrorCodes(error)).toEqual([
      "ERR_TLS_CERT_ALTNAME_INVALID",
    ]);
  });

  it("uses MONGODB_URI when no URI argument is supplied", async () => {
    const uri = "mongodb+srv://test-user:test-password@example.test/test";
    vi.stubEnv("MONGODB_URI", uri);
    const connect = vi.spyOn(mongoose, "connect").mockResolvedValue(mongoose);

    try {
      const connections = await Promise.all([connectToDatabase(), connectToDatabase()]);
      expect(connections[0]).toBe(mongoose.connection);
      expect(connections[1]).toBe(mongoose.connection);
      expect(connect).toHaveBeenCalledOnce();
      expect(connect).toHaveBeenCalledWith(uri);
    } finally {
      connect.mockRestore();
      vi.unstubAllEnvs();
    }
  });
});
