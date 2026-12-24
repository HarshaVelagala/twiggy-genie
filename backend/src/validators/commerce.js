const isRecord = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
export function validateCartItem(body) {
  if (!isRecord(body) || Object.keys(body).some((key) => !["dishId", "quantity"].includes(key))) return null;
  if (typeof body.dishId !== "string" || !/^[A-Za-z0-9_-]{2,64}$/.test(body.dishId)) return null;
  if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 99) return null;
  return { dishId: body.dishId, quantity: body.quantity };
}
export function validateQuantity(body) {
  return isRecord(body) && Object.keys(body).length === 1 && Number.isInteger(body.quantity) && body.quantity >= 1 && body.quantity <= 99 ? body.quantity : null;
}
export function validateCheckout(body) {
  if (!isRecord(body) || Object.keys(body).some((key) => !["deliveryAddress", "paymentMethod", "dietaryRestrictions"].includes(key))) return null;
  if (typeof body.deliveryAddress !== "string" || !body.deliveryAddress.trim() || body.deliveryAddress.trim().length > 500) return null;
  if (!["cod", "demo"].includes(body.paymentMethod)) return null;
  let dietaryRestrictions;
  if (body.dietaryRestrictions !== undefined) {
    const value = body.dietaryRestrictions;
    const fields = ["diet", "excludedAllergens", "maxTotal", "spicePreference"];
    if (!isRecord(value) || Object.keys(value).some((key) => !fields.includes(key))) return null;
    if (value.diet !== undefined && !["veg", "egg", "nonveg", "eggetarian", "jain", "vegan"].includes(value.diet)) return null;
    if (value.excludedAllergens !== undefined && (!Array.isArray(value.excludedAllergens) || value.excludedAllergens.length > 7 || value.excludedAllergens.some((item) => typeof item !== "string" || !["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"].includes(item)))) return null;
    if (value.maxTotal !== undefined && (typeof value.maxTotal !== "number" || !Number.isFinite(value.maxTotal) || value.maxTotal < 0 || value.maxTotal > 1_000_000)) return null;
    if (value.spicePreference !== undefined && !["mild", "medium", "spicy"].includes(value.spicePreference)) return null;
    dietaryRestrictions = { ...(value.diet === undefined ? {} : { diet: value.diet }), ...(value.excludedAllergens === undefined ? {} : { excludedAllergens: [...new Set(value.excludedAllergens)] }), ...(value.maxTotal === undefined ? {} : { maxTotal: value.maxTotal }), ...(value.spicePreference === undefined ? {} : { spicePreference: value.spicePreference }) };
  }
  return { deliveryAddress: body.deliveryAddress.trim(), paymentMethod: body.paymentMethod, ...(dietaryRestrictions === undefined ? {} : { dietaryRestrictions }) };
}
