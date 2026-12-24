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
  if (!isRecord(body) || Object.keys(body).some((key) => !["deliveryAddress", "paymentMethod"].includes(key))) return null;
  if (typeof body.deliveryAddress !== "string" || !body.deliveryAddress.trim() || body.deliveryAddress.trim().length > 500) return null;
  if (!["cod", "demo"].includes(body.paymentMethod)) return null;
  return { deliveryAddress: body.deliveryAddress.trim(), paymentMethod: body.paymentMethod };
}
