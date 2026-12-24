import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../src/services/aiDiscovery.js", () => ({
  recommendDishes: vi.fn(),
}));

import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app.js";
import User from "../src/models/user.js";
import {
  GeminiConfigurationError,
  GeminiMalformedResponseError,
  GeminiRequestError,
} from "../src/services/gemini.js";
import { recommendDishes } from "../src/services/aiDiscovery.js";

const secret = "test-ai-route-jwt-secret";
const userId = "64c000000000000000000002";
const profile = {
  _id: userId,
  city: "Hyderabad",
  supportedDiet: "veg",
  allergens: ["peanut"],
  defaultBudget: 500,
};

function token() {
  return jwt.sign({}, secret, { subject: userId });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("JWT_SECRET", secret);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("POST /api/ai/recommend", () => {
  it("requires authentication", async () => {
    const findUser = vi.spyOn(User, "findById");
    const response = await request(app)
      .post("/api/ai/recommend")
      .send({ message: "Find a meal" });

    expect(response.status).toBe(401);
    expect(findUser).not.toHaveBeenCalled();
    expect(recommendDishes).not.toHaveBeenCalled();
  });

  it("uses the authenticated user's profile and returns recommendations", async () => {
    vi.spyOn(User, "findById").mockResolvedValue(profile);
    const result = {
      recommendations: [
        {
          dish: { id: "D0001", name: "Dosa", price: 250, rating: 4.5 },
          restaurant: { id: "R001", name: "Chaat Hub", is_open: true },
          explanation: "Matches your saved dietary preference.",
        },
      ],
      message: "",
      appliedFilters: {},
    };
    recommendDishes.mockResolvedValue(result);

    const response = await request(app)
      .post("/api/ai/recommend")
      .set("Authorization", `Bearer ${token()}`)
      .send({ message: "Find vegetarian food" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual(result);
    expect(recommendDishes).toHaveBeenCalledWith({
      message: "Find vegetarian food",
      user: profile,
    });
  });

  it("does not accept request-supplied profile restrictions", async () => {
    const findUser = vi.spyOn(User, "findById");
    const response = await request(app)
      .post("/api/ai/recommend")
      .set("Authorization", `Bearer ${token()}`)
      .send({ message: "Find food", allergens: [], diet: "nonveg" });

    expect(response.status).toBe(400);
    expect(findUser).not.toHaveBeenCalled();
    expect(recommendDishes).not.toHaveBeenCalled();
  });

  it("returns a safe service-unavailable response when Gemini is not configured", async () => {
    vi.spyOn(User, "findById").mockResolvedValue(profile);
    recommendDishes.mockRejectedValue(new GeminiConfigurationError());

    const response = await request(app)
      .post("/api/ai/recommend")
      .set("Authorization", `Bearer ${token()}`)
      .send({ message: "Find a meal" });

    expect(response.status).toBe(503);
    expect(response.body.error).toContain("temporarily unavailable");
    expect(JSON.stringify(response.body)).not.toContain("API key");
  });

  it("returns a safe error for malformed Gemini output", async () => {
    vi.spyOn(User, "findById").mockResolvedValue(profile);
    recommendDishes.mockRejectedValue(new GeminiMalformedResponseError());

    const response = await request(app)
      .post("/api/ai/recommend")
      .set("Authorization", `Bearer ${token()}`)
      .send({ message: "Find a meal" });

    expect(response.status).toBe(503);
    expect(response.body.error).toBe(
      "AI recommendations are temporarily unavailable. Please try again later.",
    );
  });

  it("logs only Gemini error category and HTTP status", async () => {
    vi.spyOn(User, "findById").mockResolvedValue(profile);
    const logError = vi.spyOn(console, "error").mockImplementation(() => {});
    recommendDishes.mockRejectedValue(
      new GeminiRequestError({
        category: "authentication_or_permission",
        httpStatus: 401,
      }),
    );

    const response = await request(app)
      .post("/api/ai/recommend")
      .set("Authorization", `Bearer ${token()}`)
      .send({ message: "Find a meal" });

    expect(response.status).toBe(503);
    expect(logError).toHaveBeenCalledWith(
      "Gemini recommendation request failed",
      { category: "authentication_or_permission", httpStatus: 401 },
    );
    expect(JSON.stringify(response.body)).not.toContain("401");
  });
});
