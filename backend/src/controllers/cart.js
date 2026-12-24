import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";
import { cartGuardrailError, hydrateCart, previewOrderForCart } from "../services/commerce.js";
import { validateCartItem, validateQuantity } from "../validators/commerce.js";

async function sendCart(userId, response) {
  const cart = await Cart.findOne({ userId }).lean();
  return response.status(200).json({ cart: await hydrateCart(cart) });
}
export async function getCart(request, response, next) {
  try { return await sendCart(request.userId, response); } catch (error) { return next(error); }
}
export async function addCartItem(request, response, next) {
  const item = validateCartItem(request.body);
  if (!item) return response.status(400).json({ error: "Provide a valid dishId and integer quantity from 1 to 99" });
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const dish = await Dish.findOne({ id: item.dishId }).session(session).lean();
      if (!dish) { const error = new Error("Dish not found"); error.status = 404; throw error; }
      const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).session(session).lean();
      if (!restaurant || !restaurant.is_open) { const error = new Error("This dish is currently unavailable"); error.status = 409; throw error; }
      const cart = await Cart.findOne({ userId: request.userId }).session(session);
      const items = (cart?.items ?? []).map(({ dishId, quantity }) => ({ dishId, quantity }));
      const current = items.find((entry) => entry.dishId === item.dishId);
      if (current) current.quantity = Math.min(99, current.quantity + item.quantity);
      else items.push(item);
      const preview = await previewOrderForCart({ userId: request.userId, checkout: { deliveryAddress: "", paymentMethod: "cod" }, session, cartOverride: { items, revision: cart?.revision ?? 0 } });
      if (!preview.availability) throw cartGuardrailError(preview);
      const nextCart = cart ?? new Cart({ userId: request.userId, items: [] });
      nextCart.items = items;
      await nextCart.save({ session });
    });
    return await sendCart(request.userId, response);
  } catch (error) { if (error.status) return response.status(error.status).json({ error: error.message }); return next(error); }
  finally { await session.endSession(); }
}
export async function updateCartItem(request, response, next) {
  const quantity = validateQuantity(request.body);
  if (!quantity) return response.status(400).json({ error: "Quantity must be an integer from 1 to 99" });
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const dish = await Dish.findOne({ id: request.params.dishId }).session(session).lean();
      if (!dish) { const error = new Error("This dish is no longer available"); error.status = 409; throw error; }
      const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).session(session).lean();
      if (!restaurant || !restaurant.is_open) { const error = new Error("This dish is currently unavailable"); error.status = 409; throw error; }
      const cart = await Cart.findOne({ userId: request.userId }).session(session);
      if (!cart || !cart.items.some((item) => item.dishId === request.params.dishId)) { const error = new Error("Cart item not found"); error.status = 404; throw error; }
      const items = cart.items.map((entry) => ({ dishId: entry.dishId, quantity: entry.dishId === request.params.dishId ? quantity : entry.quantity }));
      const preview = await previewOrderForCart({ userId: request.userId, checkout: { deliveryAddress: "", paymentMethod: "cod" }, session, cartOverride: { items, revision: cart.revision ?? 0 } });
      if (!preview.availability) throw cartGuardrailError(preview);
      cart.items = items;
      await cart.save({ session });
    });
    return await sendCart(request.userId, response);
  } catch (error) { if (error.status) return response.status(error.status).json({ error: error.message }); return next(error); }
  finally { await session.endSession(); }
}
export async function removeCartItem(request, response, next) {
  try {
    const cart = await Cart.findOne({ userId: request.userId });
    if (!cart) return response.status(404).json({ error: "Cart item not found" });
    cart.items = cart.items.filter((item) => item.dishId !== request.params.dishId);
    await cart.save();
    return await sendCart(request.userId, response);
  } catch (error) { return next(error); }
}
export async function clearCart(request, response, next) {
  try { await Cart.findOneAndUpdate({ userId: request.userId }, { $set: { items: [] }, $inc: { revision: 1 } }); return response.status(200).json({ cart: { items: [], groups: [], total: 0, count: 0 } }); } catch (error) { return next(error); }
}
