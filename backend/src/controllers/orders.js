import { randomUUID } from "node:crypto";
import Order from "../models/order.js";
import { createOrdersForCart } from "../services/commerce.js";
import { validateCheckout } from "../validators/commerce.js";

export async function checkout(request, response, next) {
  const checkout = validateCheckout(request.body);
  if (!checkout) return response.status(400).json({ error: "Provide a delivery address and payment method (cod or demo)" });
  const suppliedKey = request.get("Idempotency-Key");
  if (suppliedKey !== undefined && (typeof suppliedKey !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(suppliedKey))) return response.status(400).json({ error: "Invalid Idempotency-Key" });
  const checkoutKey = suppliedKey ?? randomUUID();
  try {
    const existing = await Order.find({ userId: request.userId, checkoutKey }).sort({ createdAt: 1 });
    if (existing.length) return response.status(200).json({ orders: existing, replayed: true });
    const cart = await (await import("../models/cart.js")).default.findOne({ userId: request.userId });
    const orders = await createOrdersForCart({ userId: request.userId, cart, checkout, checkoutKey });
    return response.status(201).json({ orders, replayed: false });
  } catch (error) {
    if (error.status) return response.status(error.status).json({ error: error.message });
    if (error?.code === 11000) {
      try { const orders = await Order.find({ userId: request.userId, checkoutKey }).sort({ createdAt: 1 }); if (orders.length) return response.status(200).json({ orders, replayed: true }); } catch (lookupError) { return next(lookupError); }
    }
    return next(error);
  }
}
export async function listOrders(request, response, next) {
  try { const orders = await Order.find({ userId: request.userId }).sort({ createdAt: -1 }).lean(); return response.status(200).json({ orders }); } catch (error) { return next(error); }
}
export async function getOrder(request, response, next) {
  if (!/^[a-f\d]{24}$/i.test(request.params.orderId)) return response.status(400).json({ error: "Invalid order ID" });
  try { const order = await Order.findOne({ _id: request.params.orderId, userId: request.userId }).lean(); if (!order) return response.status(404).json({ error: "Order not found" }); return response.status(200).json({ order }); } catch (error) { return next(error); }
}
