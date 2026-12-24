import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";
import Order from "../models/order.js";

export async function hydrateCart(cart) {
  if (!cart) return { items: [], groups: [], total: 0, count: 0 };
  const ids = cart.items.map((item) => item.dishId);
  const dishes = await Dish.find({ id: { $in: ids } }).lean();
  const byId = new Map(dishes.map((dish) => [dish.id, dish]));
  const restaurantIds = [...new Set(dishes.map((dish) => dish.restaurant_id))];
  const restaurants = await Restaurant.find({ id: { $in: restaurantIds } }).lean();
  const restaurantById = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
  const items = cart.items.flatMap(({ dishId, quantity }) => {
    const dish = byId.get(dishId); const restaurant = dish && restaurantById.get(dish.restaurant_id);
    if (!dish || !restaurant || !restaurant.is_open) return [];
    return [{ dishId, quantity, dish, restaurant, subtotal: dish.price * quantity }];
  });
  const groupsMap = new Map();
  for (const item of items) {
    if (!groupsMap.has(item.restaurant.id)) groupsMap.set(item.restaurant.id, { restaurant: item.restaurant, items: [], subtotal: 0 });
    const group = groupsMap.get(item.restaurant.id); group.items.push(item); group.subtotal += item.subtotal;
  }
  return { items, groups: [...groupsMap.values()], total: items.reduce((sum, item) => sum + item.subtotal, 0), count: items.reduce((sum, item) => sum + item.quantity, 0) };
}

export async function createOrdersForCart({ userId, cart, checkout, checkoutKey }) {
  if (!cart?.items?.length) { const error = new Error("Your cart is empty"); error.status = 400; throw error; }
  const session = await mongoose.startSession();
  let created = [];
  try {
    await session.withTransaction(async () => {
      const freshCart = await Cart.findOne({ userId }).session(session);
      if (!freshCart?.items.length) { const error = new Error("Your cart is empty"); error.status = 400; throw error; }
      const ids = freshCart.items.map((item) => item.dishId);
      const dishes = await Dish.find({ id: { $in: ids } }).session(session).lean();
      const dishMap = new Map(dishes.map((dish) => [dish.id, dish]));
      const restaurants = await Restaurant.find({ id: { $in: [...new Set(dishes.map((dish) => dish.restaurant_id))] } }).session(session).lean();
      const restaurantMap = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
      if (dishes.length !== ids.length || freshCart.items.some(({ dishId }) => !dishMap.has(dishId))) { const error = new Error("One or more dishes are no longer available"); error.status = 409; throw error; }
      const grouped = new Map();
      for (const { dishId, quantity } of freshCart.items) {
        const dish = dishMap.get(dishId); const restaurant = restaurantMap.get(dish.restaurant_id);
        if (!restaurant || !restaurant.is_open) { const error = new Error("A restaurant in your cart is unavailable"); error.status = 409; throw error; }
        if (!grouped.has(restaurant.id)) grouped.set(restaurant.id, { restaurant, items: [], subtotal: 0 });
        const group = grouped.get(restaurant.id); const subtotal = dish.price * quantity;
        group.items.push({ dishId, dishName: dish.name, quantity, unitPrice: dish.price, subtotal }); group.subtotal += subtotal;
      }
      created = await Order.insertMany([...grouped.values()].map(({ restaurant, items, subtotal }) => ({ userId, checkoutKey, restaurantId: restaurant.id, restaurantName: restaurant.name, items, subtotal, total: subtotal, deliveryAddress: checkout.deliveryAddress, paymentMethod: checkout.paymentMethod, paymentStatus: checkout.paymentMethod === "demo" ? "demo_paid" : "pending" })), { session });
      freshCart.items = [];
      await freshCart.save({ session });
    });
    return created;
  } finally { await session.endSession(); }
}
