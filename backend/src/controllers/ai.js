import User from "../models/user.js";
import {
  GeminiConfigurationError,
  GeminiMalformedResponseError,
  GeminiRequestError,
} from "../services/gemini.js";
import { recommendDishes } from "../services/aiDiscovery.js";
import { validateRecommendationBody } from "../validators/ai.js";

export async function recommend(request, response, next) {
  const validation = validateRecommendationBody(request.body);
  if (validation.error) {
    return response.status(400).json({ error: validation.error });
  }

  let user;
  try {
    user = await User.findById(request.userId);
  } catch (error) {
    return next(error);
  }
  if (!user) {
    return response.status(404).json({ error: "User not found" });
  }

  try {
    const result = await recommendDishes({
      message: validation.value.message,
      user,
    });
    return response.status(200).json(result);
  } catch (error) {
    if (
      error instanceof GeminiConfigurationError ||
      error instanceof GeminiRequestError ||
      error instanceof GeminiMalformedResponseError
    ) {
      const diagnostics =
        error instanceof GeminiConfigurationError
          ? { category: "missing_api_key", httpStatus: null }
          : error instanceof GeminiMalformedResponseError
            ? { category: "malformed_model_response", httpStatus: null }
            : { category: error.category, httpStatus: error.httpStatus };
      console.error("Gemini recommendation request failed", diagnostics);
      return response.status(503).json({
        error: "AI recommendations are temporarily unavailable. Please try again later.",
      });
    }
    return next(error);
  }
}
