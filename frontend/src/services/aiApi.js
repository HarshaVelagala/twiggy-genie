import { apiRequest } from "./api.js";
export function getFoodRecommendations(message) {
  return apiRequest("/api/ai/recommend", { method: "POST", body: JSON.stringify({ message }) });
}
