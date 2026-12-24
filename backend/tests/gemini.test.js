import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { MockGoogleGenAI, mockGenerateContent } = vi.hoisted(() => ({
  MockGoogleGenAI: vi.fn(),
  mockGenerateContent: vi.fn(),
}));

vi.mock("@google/genai", () => ({
  GoogleGenAI: MockGoogleGenAI,
  Type: {
    ARRAY: "ARRAY",
    INTEGER: "INTEGER",
    NUMBER: "NUMBER",
    OBJECT: "OBJECT",
    STRING: "STRING",
  },
}));

import {
  explainRecommendations,
  GeminiConfigurationError,
  GeminiMalformedResponseError,
  GeminiRequestError,
  parseFoodRequest,
} from "../src/services/gemini.js";

const validFoodRequest = {
  city: "Hyderabad",
  cuisine: null,
  diet: "nonveg",
  budget: 400,
  spicePreference: "spicy",
  excludedAllergens: ["peanut"],
};

beforeEach(() => {
  vi.clearAllMocks();
  MockGoogleGenAI.mockImplementation(function mockGoogleGenAI() {
    return { models: { generateContent: mockGenerateContent } };
  });
  vi.stubEnv("GEMINI_API_KEY", "test-api-key");
  vi.stubEnv("GEMINI_MODEL", "test-model");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Gemini service", () => {
  it("parses a request using the configured model and structured output", async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify(validFoodRequest),
    });

    await expect(
      parseFoodRequest("spicy chicken under 400 in Hyderabad without peanuts"),
    ).resolves.toEqual(validFoodRequest);
    expect(MockGoogleGenAI).toHaveBeenCalledWith({ apiKey: "test-api-key" });
    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({
        model: "test-model",
        config: expect.objectContaining({
          responseMimeType: "application/json",
          responseSchema: expect.objectContaining({ type: "OBJECT" }),
        }),
      }),
    );
  });

  it("uses the current structured-output model when no model is configured", async () => {
    vi.stubEnv("GEMINI_MODEL", "");
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify(validFoodRequest),
    });

    await parseFoodRequest("Find vegetarian food");

    expect(mockGenerateContent).toHaveBeenCalledWith(
      expect.objectContaining({ model: "gemini-3.5-flash-lite" }),
    );
  });

  it("fails safely when the API key is missing", async () => {
    vi.stubEnv("GEMINI_API_KEY", "");

    await expect(parseFoodRequest("something good")).rejects.toBeInstanceOf(
      GeminiConfigurationError,
    );
    expect(MockGoogleGenAI).not.toHaveBeenCalled();
  });

  it("rejects malformed or out-of-schema model responses", async () => {
    mockGenerateContent.mockResolvedValueOnce({ text: "not JSON" });
    await expect(parseFoodRequest("something good")).rejects.toBeInstanceOf(
      GeminiMalformedResponseError,
    );

    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({ ...validFoodRequest, diet: "unrestricted" }),
    });
    await expect(parseFoodRequest("something good")).rejects.toBeInstanceOf(
      GeminiMalformedResponseError,
    );
  });

  it("does not expose SDK errors or secrets", async () => {
    mockGenerateContent.mockRejectedValue(
      new Error("request failed with test-api-key"),
    );

    await expect(parseFoodRequest("something good")).rejects.toMatchObject({
      name: GeminiRequestError.name,
      message: "Gemini request failed",
    });
  });

  it("classifies structured-output failures without retaining provider details", async () => {
    mockGenerateContent.mockRejectedValue(
      Object.assign(new Error("responseSchema rejected test-api-key"), {
        status: 400,
      }),
    );

    await expect(parseFoodRequest("Find a meal")).rejects.toMatchObject({
      name: GeminiRequestError.name,
      message: "Gemini request failed",
      category: "structured_output_rejected",
      httpStatus: 400,
    });
  });

  it("classifies model failures by safe HTTP status", async () => {
    mockGenerateContent.mockRejectedValue(
      Object.assign(new Error("model not found test-api-key"), { status: 404 }),
    );

    await expect(parseFoodRequest("Find a meal")).rejects.toMatchObject({
      category: "model_unavailable",
      httpStatus: 404,
    });
  });

  it("accepts only candidate IDs and their allowed explanation reasons", async () => {
    const candidates = [
      { dishId: "D0001", availableReasons: ["diet", "budget"] },
    ];
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        recommendations: [{ dishId: "D0001", reason: "budget" }],
      }),
    });

    await expect(
      explainRecommendations({ maxPrice: 400 }, candidates),
    ).resolves.toEqual([{ dishId: "D0001", reason: "budget" }]);
  });

  it("rejects explanation IDs that do not belong to candidates", async () => {
    mockGenerateContent.mockResolvedValue({
      text: JSON.stringify({
        recommendations: [{ dishId: "D9999", reason: "diet" }],
      }),
    });

    await expect(
      explainRecommendations({}, [
        { dishId: "D0001", availableReasons: ["diet"] },
      ]),
    ).rejects.toBeInstanceOf(GeminiMalformedResponseError);
  });
});
