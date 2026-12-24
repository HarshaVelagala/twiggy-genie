import { apiRequest } from "./api.js";

function queryString(filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, Array.isArray(value) ? value.join(",") : String(value));
    }
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

export function getRestaurants(filters = {}) {
  return apiRequest(`/api/restaurants${queryString(filters)}`);
}

export function getRestaurant(id) {
  return apiRequest(`/api/restaurants/${encodeURIComponent(id)}`);
}

export function getRestaurantMenu(id, filters = {}) {
  return apiRequest(
    `/api/restaurants/${encodeURIComponent(id)}/menu${queryString(filters)}`,
  );
}
