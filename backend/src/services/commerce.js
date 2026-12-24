import mongoose from "mongoose";
import Cart from "../models/cart.js";
import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";
import Order from "../models/order.js";
import User from "../models/user.js";
import { createHash } from "node:crypto";

const DIETS = { veg: ["veg"], nonveg: ["veg", "egg", "nonveg"], eggetarian: ["veg", "egg"], jain: ["veg"] };
const REQUESTED_DIETS = { veg: ["veg"], egg: ["egg"], nonveg: ["nonveg"], eggetarian: ["veg", "egg"], jain: ["veg"] };
const ALLERGENS = new Set(["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"]);

function canonicalAllergen(value) {
  const key = String(value).toLowerCase().trim().replace(/[ -]+/g, "_");
  const aliases = { milk: "dairy", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut", tree_nuts: "tree_nut" };
  return aliases[key] ?? key;
}

export async function previewOrderForCart({ userId, checkout, session, userOverride, cartOverride }) {
  let user = userOverride; let cart = cartOverride;
  if (!user || !cart) {
    const userQuery = user ? null : User.findById(userId); const cartQuery = cart ? null : Cart.findOne({ userId });
    if (session) { userQuery?.session(session); cartQuery?.session(session); }
    const [foundUser, foundCart] = await Promise.all([userQuery?.lean(), cartQuery?.lean()]);
    user ??= foundUser; cart ??= foundCart;
  }
  if (!user) { const error = new Error("User not found"); error.status = 404; throw error; }
  if (!cart?.items?.length) { const error = new Error("Your cart is empty"); error.status = 400; throw error; }
  const ids = cart.items.map((item) => item.dishId);
  const dishQuery = Dish.find({ id: { $in: ids } }); if (session) dishQuery.session(session);
  const dishes = await dishQuery.lean();
  const dishMap = new Map(dishes.map((dish) => [dish.id, dish]));
  const restaurantQuery = Restaurant.find({ id: { $in: [...new Set(dishes.map((dish) => dish.restaurant_id))] } }); if (session) restaurantQuery.session(session);
  const restaurants = await restaurantQuery.lean();
  const restaurantMap = new Map(restaurants.map((restaurant) => [restaurant.id, restaurant]));
  const allowed = DIETS[user.supportedDiet];
  const requestedDiet = checkout.dietaryRestrictions?.diet;
  const requestedAllowed = requestedDiet === "vegan" ? null : requestedDiet ? REQUESTED_DIETS[requestedDiet] : undefined;
  const effectiveAllowed = requestedDiet === undefined ? allowed : allowed && requestedAllowed ? allowed.filter((type) => requestedAllowed.includes(type)) : null;
  const knownAllergens = Array.isArray(user.allergens) && user.allergens.every((item) => ALLERGENS.has(canonicalAllergen(item)));
  const requestAllergens = checkout.dietaryRestrictions?.excludedAllergens ?? [];
  const restrictionsVerified = Boolean(requestedDiet !== "vegan" && effectiveAllowed?.length && knownAllergens && requestAllergens.every((item) => ALLERGENS.has(canonicalAllergen(item))));
  const items = cart.items.map(({ dishId, quantity }) => {
    const dish = dishMap.get(dishId); const restaurant = dish && restaurantMap.get(dish.restaurant_id);
    const issues = [];
    if (!dish) issues.push("dish_unavailable");
    if (!restaurant || !restaurant.is_open) issues.push("restaurant_closed_or_unavailable");
    if (dish && restrictionsVerified && (!effectiveAllowed.includes(dish.veg_type) || (user.supportedDiet === "jain" && !dish.jain_friendly) || (requestedDiet === "jain" && !dish.jain_friendly))) issues.push("diet_restriction");
    const spice = checkout.dietaryRestrictions?.spicePreference;
    if (dish && spice && !Number.isFinite(dish.spice_level)) issues.push("spice_data_unverified");
    if (dish && spice && (spice === "mild" ? dish.spice_level > 2 : spice === "medium" ? dish.spice_level < 2 || dish.spice_level > 3 : dish.spice_level < 4)) issues.push("spice_restriction");
    if (dish && restrictionsVerified && (!Array.isArray(dish.allergens) || dish.allergens.some((allergen) => !ALLERGENS.has(canonicalAllergen(allergen))))) issues.push("allergen_data_unverified");
    if (dish && restrictionsVerified && [...(user.allergens ?? []), ...requestAllergens].map(canonicalAllergen).some((allergen) => dish.allergens?.map(canonicalAllergen).includes(allergen))) issues.push("allergen_restriction");
    return { dishId, quantity, dish: dish ? { id: dish.id, name: dish.name, vegType: dish.veg_type, allergens: dish.allergens, unitPrice: dish.price, prepMinutes: dish.prep_minutes } : null, restaurant: restaurant ? { id: restaurant.id, name: restaurant.name, isOpen: restaurant.is_open } : null, subtotal: dish ? dish.price * quantity : null, available: Boolean(dish && restaurant?.is_open && restrictionsVerified && !issues.length), issues };
  });
  const subtotal = items.reduce((sum, item) => sum + (item.subtotal ?? 0), 0);
  const restrictionsValid = restrictionsVerified && items.every((item) => item.available);
  const limits = [Number(user.defaultBudget) > 0 ? user.defaultBudget : null, checkout.dietaryRestrictions?.maxTotal].filter((value) => value !== null && value !== undefined);
  const effectiveBudget = limits.length ? Math.min(...limits) : null;
  const budgetExceeded = effectiveBudget !== null && subtotal > effectiveBudget;
  const preparationMinutes = items.length && items.every((item) => Number.isFinite(item.dish?.prepMinutes)) ? Math.max(...items.map((item) => item.dish.prepMinutes)) : null;
  const availability = restrictionsValid && !budgetExceeded;
  const restaurantById = new Map(items.filter((item) => item.restaurant).map((item) => [item.restaurant.id, item.restaurant]));
  const payload = { userId: String(userId), checkout, cartRevision: Number(cart.revision ?? 0), cart: items.map(({ dishId, quantity, dish, restaurant, subtotal: lineSubtotal, available, issues }) => ({ dishId, quantity, dish, restaurant, subtotal: lineSubtotal, available, issues })), profile: { supportedDiet: user.supportedDiet, allergens: user.allergens, defaultBudget: user.defaultBudget }, availability, budget: effectiveBudget, budgetExceeded };
  const fingerprint = createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  return { restaurant: [...restaurantById.values()], items, subtotal, fees: 0, feeStatus: "no_configured_fee", total: subtotal, availability, restrictionsVerified, budget: effectiveBudget, budgetExceeded, eta: { minutes: null, preparationMinutes, status: "delivery_eta_unavailable", reason: "Customer coordinates and a travel-time service are not configured; preparationMinutes is a kitchen preparation estimate only." }, fingerprint };
}

export function cartGuardrailError(preview) {
  const error = new Error(preview.budgetExceeded ? `The complete basket total exceeds the saved budget of ${preview.budget}` : "The cart contains a dish that conflicts with saved dietary, allergen, or availability restrictions");
  error.status = 409;
  return error;
}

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

export async function createOrdersForCart({ userId, cart, checkout, checkoutKey, expectedPreviewFingerprint }) {
  if (typeof expectedPreviewFingerprint !== "string" || !/^[a-f0-9]{64}$/.test(expectedPreviewFingerprint)) { const error = new Error("A fresh checkout preview and explicit confirmation are required"); error.status = 400; throw error; }
  if (!cart?.items?.length) { const error = new Error("Your cart is empty"); error.status = 400; throw error; }
  const session = await mongoose.startSession();
  let created = [];
  try {
    await session.withTransaction(async () => {
      const freshCart = await Cart.findOne({ userId }).session(session);
      if (!freshCart?.items.length) { const error = new Error("Your cart is empty"); error.status = 400; throw error; }
      const ids = freshCart.items.map((item) => item.dishId);
      const currentPreview = await previewOrderForCart({ userId, checkout, session });
      if (currentPreview.fingerprint !== expectedPreviewFingerprint || !currentPreview.availability) { const error = new Error("Cart, pricing, availability, or dietary restrictions changed after preview"); error.status = 409; throw error; }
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
