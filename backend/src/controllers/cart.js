import Cart from "../models/cart.js";
import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";
import { hydrateCart } from "../services/commerce.js";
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
  try {
    const dish = await Dish.findOne({ id: item.dishId }).lean();
    if (!dish) return response.status(404).json({ error: "Dish not found" });
    const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).lean();
    if (!restaurant || !restaurant.is_open) return response.status(409).json({ error: "This dish is currently unavailable" });
    const cart = await Cart.findOneAndUpdate({ userId: request.userId }, { $setOnInsert: { userId: request.userId, items: [] } }, { upsert: true, new: true, setDefaultsOnInsert: true });
    const current = cart.items.find((entry) => entry.dishId === item.dishId);
    if (current) current.quantity = Math.min(99, current.quantity + item.quantity);
    else cart.items.push(item);
    await cart.save();
    return await sendCart(request.userId, response);
  } catch (error) { return next(error); }
}
export async function updateCartItem(request, response, next) {
  const quantity = validateQuantity(request.body);
  if (!quantity) return response.status(400).json({ error: "Quantity must be an integer from 1 to 99" });
  try {
    const dish = await Dish.findOne({ id: request.params.dishId }).lean();
    if (!dish) return response.status(409).json({ error: "This dish is no longer available" });
    const restaurant = await Restaurant.findOne({ id: dish.restaurant_id }).lean();
    if (!restaurant || !restaurant.is_open) return response.status(409).json({ error: "This dish is currently unavailable" });
    const cart = await Cart.findOne({ userId: request.userId });
    if (!cart || !cart.items.some((item) => item.dishId === request.params.dishId)) return response.status(404).json({ error: "Cart item not found" });
    cart.items.find((item) => item.dishId === request.params.dishId).quantity = quantity;
    await cart.save();
    return await sendCart(request.userId, response);
  } catch (error) { return next(error); }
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
  try { await Cart.findOneAndUpdate({ userId: request.userId }, { $set: { items: [] } }); return response.status(200).json({ cart: { items: [], groups: [], total: 0, count: 0 } }); } catch (error) { return next(error); }
}
