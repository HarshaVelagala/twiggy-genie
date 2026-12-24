import { apiRequest } from "./api.js";
export const getCart = () => apiRequest("/api/cart");
export const addCartItem = (dishId, quantity) => apiRequest("/api/cart/items", { method: "POST", body: JSON.stringify({ dishId, quantity }) });
export const updateCartItem = (dishId, quantity) => apiRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
export const removeCartItem = (dishId) => apiRequest(`/api/cart/items/${encodeURIComponent(dishId)}`, { method: "DELETE" });
export const clearCart = () => apiRequest("/api/cart", { method: "DELETE" });
export const checkout = (details, key) => apiRequest("/api/orders", { method: "POST", headers: { "Idempotency-Key": key }, body: JSON.stringify(details) });
export const getOrders = () => apiRequest("/api/orders");
export const getOrder = (id) => apiRequest(`/api/orders/${encodeURIComponent(id)}`);
