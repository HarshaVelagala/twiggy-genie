const restaurantFields = new Set(["id", "name", "city", "cuisine", "description", "lat", "lng", "rating", "open_hours", "is_open", "price_band"]);
const dishFields = new Set(["id", "restaurant_id", "name", "veg_type", "jain_friendly", "spice_level", "allergens", "price", "prep_minutes", "rating"]);
const allergens = new Set(["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"]);
const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
function validateFields(body, allowed, required, checks) {
  if (!isRecord(body) || Object.keys(body).some((key) => !allowed.has(key)) || required.some((key) => body[key] === undefined)) return null;
  for (const [field, check] of Object.entries(checks)) if (body[field] !== undefined && !check(body[field])) return null;
  return Object.fromEntries(Object.entries(body).map(([key, value]) => [key, typeof value === "string" ? value.trim() : value]));
}
const text = (max) => (v) => typeof v === "string" && v.trim().length > 0 && v.trim().length <= max;
const finite = (min, max) => (v) => typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
export function validateRestaurantInput(body, { partial = false } = {}) {
  return validateFields(body, restaurantFields, partial ? [] : [...restaurantFields], {
    id: (v) => typeof v === "string" && /^R\d{3,6}$/.test(v), name: text(120), city: text(100), cuisine: text(100), description: text(1000),
    lat: finite(-90, 90), lng: finite(-180, 180), rating: finite(0, 5), open_hours: text(100), is_open: (v) => typeof v === "boolean", price_band: (v) => Number.isInteger(v) && v >= 1 && v <= 4,
  });
}
export function validateDishInput(body, { partial = false } = {}) {
  return validateFields(body, dishFields, partial ? [] : [...dishFields], {
    id: (v) => typeof v === "string" && /^D\d{4,7}$/.test(v), restaurant_id: (v) => typeof v === "string" && /^R\d{3,6}$/.test(v), name: text(160),
    veg_type: (v) => ["veg", "egg", "nonveg"].includes(v), jain_friendly: (v) => typeof v === "boolean", spice_level: (v) => Number.isInteger(v) && v >= 0 && v <= 5,
    allergens: (v) => Array.isArray(v) && v.length <= allergens.size && v.every((item) => typeof item === "string" && allergens.has(item)),
    price: finite(0, 1000000), prep_minutes: (v) => Number.isInteger(v) && v >= 0 && v <= 1440, rating: finite(0, 5),
  });
}
export function validateAdminListQuery(query, { statuses = false } = {}) {
  const allowed = new Set(statuses ? ["page", "limit", "status"] : ["page", "limit", "search", "restaurantId"]);
  if (!isRecord(query) || Object.keys(query).some((key) => !allowed.has(key))) return null;
  const page = query.page === undefined ? 1 : Number(query.page); const limit = query.limit === undefined ? 20 : Number(query.limit);
  if (!Number.isInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1 || limit > 100) return null;
  if (statuses && query.status !== undefined && !["placed", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"].includes(query.status)) return null;
  if (!statuses && ((query.search !== undefined && (typeof query.search !== "string" || query.search.length > 100)) || (query.restaurantId !== undefined && !/^R\d{3,6}$/.test(query.restaurantId)))) return null;
  return { page, limit, ...(query.status ? { status: query.status } : {}), ...(query.search ? { search: query.search.trim() } : {}), ...(query.restaurantId ? { restaurantId: query.restaurantId } : {}) };
}
