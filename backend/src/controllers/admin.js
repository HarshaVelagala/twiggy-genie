import mongoose from "mongoose";
import Restaurant from "../models/restaurant.js";
import Dish from "../models/dish.js";
import Order from "../models/order.js";
import User from "../models/user.js";
import { validateAdminListQuery, validateDishInput, validateRestaurantInput } from "../validators/admin.js";

const statuses = ["placed", "confirmed", "preparing", "out_for_delivery", "delivered", "cancelled"];
const transitions = { placed: ["confirmed", "cancelled"], confirmed: ["preparing", "cancelled"], preparing: ["out_for_delivery", "cancelled"], out_for_delivery: ["delivered"], delivered: [], cancelled: [] };
export async function dashboard(_request, response, next) {
  try {
    const [restaurants, dishes, users, orders, revenue, recent, grouped] = await Promise.all([
      Restaurant.countDocuments(), Dish.countDocuments(), User.countDocuments(), Order.countDocuments(),
      Order.aggregate([{ $group: { _id: null, total: { $sum: "$total" } } }]),
      Order.find().sort({ createdAt: -1 }).limit(10).lean(),
      Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);
    return response.json({ totals: { restaurants, dishes, users, orders, revenue: revenue[0]?.total ?? 0 }, recentOrders: recent, statusSummary: Object.fromEntries(statuses.map((status) => [status, grouped.find((row) => row._id === status)?.count ?? 0])) });
  } catch (error) { return next(error); }
}
function pageResult(data, total, page, limit) { return { data, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) } }; }
export async function listRestaurants(request, response, next) {
  const q = validateAdminListQuery(request.query); if (!q) return response.status(400).json({ error: "Invalid restaurant query" });
  try { const filter = q.search ? { $or: ["name", "city", "cuisine"].map((field) => ({ [field]: new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") })) } : {}; const [data, total] = await Promise.all([Restaurant.find(filter).sort({ name: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), Restaurant.countDocuments(filter)]); return response.json(pageResult(data, total, q.page, q.limit)); } catch (error) { return next(error); }
}
export async function createRestaurant(request, response, next) {
  const value = validateRestaurantInput(request.body); if (!value) return response.status(400).json({ error: "Invalid restaurant details" });
  try { const restaurant = await Restaurant.create(value); return response.status(201).json({ restaurant }); } catch (error) { if (error?.code === 11000) return response.status(409).json({ error: "Restaurant ID already exists" }); return next(error); }
}
export async function updateRestaurant(request, response, next) {
  if (!/^R\d{3,6}$/.test(request.params.id)) return response.status(400).json({ error: "Invalid restaurant ID" });
  const value = validateRestaurantInput(request.body, { partial: true }); if (!value || !Object.keys(value).length || value.id !== undefined) return response.status(400).json({ error: "Invalid restaurant details" });
  try { const restaurant = await Restaurant.findOneAndUpdate({ id: request.params.id }, { $set: value }, { new: true, runValidators: true }); if (!restaurant) return response.status(404).json({ error: "Restaurant not found" }); return response.json({ restaurant }); } catch (error) { return next(error); }
}
export async function listDishes(request, response, next) {
  const q = validateAdminListQuery(request.query); if (!q) return response.status(400).json({ error: "Invalid dish query" });
  try { const filter = { ...(q.restaurantId ? { restaurant_id: q.restaurantId } : {}), ...(q.search ? { name: new RegExp(q.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") } : {}) }; const [data, total] = await Promise.all([Dish.find(filter).sort({ name: 1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), Dish.countDocuments(filter)]); return response.json(pageResult(data, total, q.page, q.limit)); } catch (error) { return next(error); }
}
export async function createDish(request, response, next) {
  const value = validateDishInput(request.body); if (!value) return response.status(400).json({ error: "Invalid dish details" });
  try { if (!(await Restaurant.exists({ id: value.restaurant_id }))) return response.status(400).json({ error: "Restaurant does not exist" }); const dish = await Dish.create(value); return response.status(201).json({ dish }); } catch (error) { if (error?.code === 11000) return response.status(409).json({ error: "Dish ID already exists" }); return next(error); }
}
export async function updateDish(request, response, next) {
  if (!/^D\d{4,7}$/.test(request.params.id)) return response.status(400).json({ error: "Invalid dish ID" });
  const value = validateDishInput(request.body, { partial: true }); if (!value || !Object.keys(value).length || value.id !== undefined) return response.status(400).json({ error: "Invalid dish details" });
  try { if (value.restaurant_id && !(await Restaurant.exists({ id: value.restaurant_id }))) return response.status(400).json({ error: "Restaurant does not exist" }); const dish = await Dish.findOneAndUpdate({ id: request.params.id }, { $set: value }, { new: true, runValidators: true }); if (!dish) return response.status(404).json({ error: "Dish not found" }); return response.json({ dish }); } catch (error) { return next(error); }
}
export async function listOrders(request, response, next) {
  const q = validateAdminListQuery(request.query, { statuses: true }); if (!q) return response.status(400).json({ error: "Invalid order query" });
  try { const filter = q.status ? { status: q.status } : {}; const [data, total] = await Promise.all([Order.find(filter).sort({ createdAt: -1 }).skip((q.page - 1) * q.limit).limit(q.limit).lean(), Order.countDocuments(filter)]); return response.json(pageResult(data, total, q.page, q.limit)); } catch (error) { return next(error); }
}
export async function getOrder(request, response, next) {
  if (!mongoose.isValidObjectId(request.params.orderId)) return response.status(400).json({ error: "Invalid order ID" });
  try { const order = await Order.findById(request.params.orderId).lean(); if (!order) return response.status(404).json({ error: "Order not found" }); return response.json({ order }); } catch (error) { return next(error); }
}
export async function updateOrderStatus(request, response, next) {
  if (!request.body || Object.keys(request.body).length !== 1 || !statuses.includes(request.body.status)) return response.status(400).json({ error: "Invalid order status" });
  if (!mongoose.isValidObjectId(request.params.orderId)) return response.status(400).json({ error: "Invalid order ID" });
  try {
    const order = await Order.findById(request.params.orderId);
    if (!order) return response.status(404).json({ error: "Order not found" });
    if (!transitions[order.status]?.includes(request.body.status)) return response.status(409).json({ error: `Cannot transition order from ${order.status} to ${request.body.status}` });
    const updated = await Order.findOneAndUpdate(
      { _id: order._id, status: order.status },
      { $set: { status: request.body.status }, $push: { statusHistory: { status: request.body.status, changedAt: new Date(), changedBy: request.userId } } },
      { new: true, runValidators: true },
    );
    if (!updated) return response.status(409).json({ error: "Order status changed concurrently. Reload and try again." });
    return response.json({ order: updated });
  } catch (error) { return next(error); }
}
