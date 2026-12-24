const PROFILE_DIETS = {
  veg: ["veg"],
  nonveg: ["veg", "egg", "nonveg"],
  eggetarian: ["veg", "egg"],
  jain: ["veg"],
};
const REQUEST_DIETS = {
  veg: ["veg"], egg: ["egg"], nonveg: ["nonveg"],
  eggetarian: ["veg", "egg"], jain: ["veg"], vegan: [],
};
const ALLERGENS = ["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"];
const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

const canonicalAllergen = (value) => ({ milk: "dairy", peanuts: "peanut", groundnut: "peanut", groundnuts: "peanut", tree_nuts: "tree_nut" }[value] ?? value);
const normalize = (value) => String(value ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const clone = (value) => structuredClone(value);

export function createGenieState(user) {
  return {
    constraints: {
      profileDiet: user.supportedDiet ?? "veg",
      requestedDiet: null,
      allergens: [...new Set((user.allergens ?? []).map((item) => canonicalAllergen(String(item).toLowerCase().replace(/[ -]+/g, "_"))))],
      budget: Number(user.defaultBudget) > 0 ? Number(user.defaultBudget) : null,
      spicePreference: null,
      city: user.city ?? "",
    },
    preferredRestaurant: null,
    pendingRestaurants: null,
    pendingReplacement: null,
    lastDishId: null,
    pendingCandidates: null,
    pendingPreview: null,
    awaitingAddress: false,
    deliveryAddress: user.address ?? "",
    cart: { items: [], groups: [], total: 0, count: 0 },
  };
}

export function serializeGenieState(state) {
  return JSON.stringify({
    constraints: state.constraints,
    preferredRestaurant: state.preferredRestaurant,
    lastDishId: state.lastDishId,
    cart: state.cart,
  });
}

export function restoreGenieState(user, saved) {
  const initial = createGenieState(user);
  if (!saved) return initial;
  try {
    const value = JSON.parse(saved);
    if (!value || typeof value !== "object") return initial;
    const safeAllergens = Array.isArray(value.constraints?.allergens)
      ? value.constraints.allergens.filter((allergen) => ALLERGENS.includes(allergen))
      : initial.constraints.allergens;
    return {
      ...initial,
      constraints: {
        ...initial.constraints,
        requestedDiet: REQUEST_DIETS[value.constraints?.requestedDiet] ? value.constraints.requestedDiet : null,
        allergens: [...new Set([...initial.constraints.allergens, ...safeAllergens])],
        budget: (() => { const limits = [initial.constraints.budget, Number(value.constraints?.budget) > 0 ? Number(value.constraints.budget) : null].filter((item) => item !== null); return limits.length ? Math.min(...limits) : null; })(),
        spicePreference: ["mild", "medium", "spicy"].includes(value.constraints?.spicePreference) ? value.constraints.spicePreference : null,
        city: typeof value.constraints?.city === "string" ? value.constraints.city.slice(0, 100) : initial.constraints.city,
      },
      preferredRestaurant: value.preferredRestaurant && /^R\d{3}$/.test(value.preferredRestaurant.id)
        ? { id: value.preferredRestaurant.id, name: String(value.preferredRestaurant.name ?? "Restaurant").slice(0, 100) }
        : null,
      lastDishId: /^D\d{4}$/.test(value.lastDishId ?? "") ? value.lastDishId : null,
    };
  } catch {
    return initial;
  }
}

function stripConstraintText(message) {
  return message
    .replace(/\b(?:under|below|less than|up to|at most|budget(?: of)?)\s*(?:₹|rs\.?|rupees?)?\s*\d+(?:\.\d+)?/gi, " ")
    .replace(/\b(?:no|without|avoid|exclude|allergic to|allergy to|free of|free from)\s+(?:any\s+)?(?:dairy|milk|eggs?|gluten|peanuts?|groundnuts?|shellfish|soy|tree[ -]nuts?)\b/gi, " ")
    .replace(/\b(?:dairy|milk|eggs?|gluten|peanuts?|groundnuts?|shellfish|soy|tree[ -]nuts?)[ -]free\b/gi, " ")
    .replace(/\b(?:mild|medium|spicy|not too spicy|vegetarian|vegan|jain|eggetarian|non[ -]?vegetarian|nonveg)\b/gi, " ")
    .replace(/\b(?:in|near)\s+[a-z][a-z .'-]{1,40}$/i, " ")
    .replace(/\b(?:please|find|recommend|show me|i want|i would like|i'd like|i am craving|i'm craving|can i get|give me|order|some|something|food|dish|for me|the|a|an|with|without|from|at|under|and)\b/gi, " ")
    .replace(/[^a-z0-9 -]/gi, " ").replace(/\s+/g, " ").trim();
}

function mentionedAllergens(message) {
  const found = new Set();
  const lowered = message.toLowerCase();
  const exclusion = /\b(?:no|without|avoid|exclude|allergic to|allergy to|free of|free from)\b/;
  const mentions = [
    ["dairy", /\b(?:dairy|milk)\b/g], ["egg", /\beggs?\b/g], ["gluten", /\bgluten\b/g],
    ["peanut", /\b(?:peanuts?|groundnuts?)\b/g], ["shellfish", /\bshellfish\b/g],
    ["soy", /\bsoy(?:beans?)?\b/g], ["tree_nut", /\btree[ -]nuts?\b/g],
  ];
  for (const [allergen, pattern] of mentions) {
    for (const match of lowered.matchAll(pattern)) {
      const before = lowered.slice(Math.max(0, match.index - 48), match.index);
      const after = lowered.slice(match.index + match[0].length, match.index + match[0].length + 10);
      if (exclusion.test(before) || /^\s*[- ]free\b/.test(after)) found.add(allergen);
    }
  }
  return [...found];
}

function updateConstraints(state, message) {
  const next = clone(state.constraints);
  next.dietConflict = false;
  next.allergens = [...new Set([...next.allergens, ...mentionedAllergens(message)])];
  const lower = message.toLowerCase();
  const requested = lower.match(/\b(vegan|jain|eggetarian|vegetarian|non[ -]?vegetarian|nonveg)\b/)?.[1];
  if (requested) {
    const requestedDiet = requested.startsWith("non") ? "nonveg" : requested === "vegetarian" ? "veg" : requested.replace("-", "");
    const profile = PROFILE_DIETS[next.profileDiet] ?? [];
    const target = REQUEST_DIETS[requestedDiet] ?? [];
    if (requestedDiet === "vegan") { next.requestedDiet = "vegan"; next.dietConflict = true; }
    else if (target.length && profile.some((type) => target.includes(type))) next.requestedDiet = requestedDiet;
    else next.dietConflict = true;
  }
  const budget = [...message.matchAll(/\b(?:under|below|less than|up to|at most|budget(?: of)?)\s*(?:₹|rs\.?|rupees?)?\s*(\d+(?:\.\d+)?)/gi)]
    .map((match) => Number(match[1])).filter((amount) => Number.isFinite(amount) && amount >= 0 && amount <= 1_000_000);
  if (budget.length) next.budget = Math.min(...[next.budget, ...budget].filter((value) => value !== null));
  if (/\b(?:mild|not (?:too )?spicy|less spicy|no spice)\b/i.test(message)) next.spicePreference = "mild";
  else if (/\bmedium(?:ly)?\s+(?:spicy|spice)\b/i.test(message)) next.spicePreference = "medium";
  else if (/\bspicy\b/i.test(message)) next.spicePreference = "spicy";
  const city = message.match(/\b(?:in|near)\s+([a-z][a-z .'-]{1,40})/i);
  if (city) next.city = city[1].trim().replace(/\b\w/g, (letter) => letter.toUpperCase());
  return next;
}

function allowedTypes(constraints) {
  const profile = PROFILE_DIETS[constraints.profileDiet] ?? [];
  const requested = constraints.requestedDiet ? REQUEST_DIETS[constraints.requestedDiet] : profile;
  return profile.filter((type) => requested.includes(type));
}

function safeCandidates(candidates, constraints) {
  const allowed = allowedTypes(constraints);
  return candidates.filter((dish) => {
    if (!allowed.includes(dish.veg_type)) return false;
    if ((constraints.profileDiet === "jain" || constraints.requestedDiet === "jain") && dish.jain_friendly !== true) return false;
    if (constraints.allergens.length && (!Array.isArray(dish.allergens) || constraints.allergens.some((item) => dish.allergens.includes(item)))) return false;
    if (constraints.spicePreference && !Number.isFinite(dish.spice_level)) return false;
    if (constraints.spicePreference && Number.isFinite(dish.spice_level)) {
      if (constraints.spicePreference === "mild" && dish.spice_level > 2) return false;
      if (constraints.spicePreference === "medium" && (dish.spice_level < 2 || dish.spice_level > 3)) return false;
      if (constraints.spicePreference === "spicy" && dish.spice_level < 4) return false;
    }
    return true;
  });
}

function cartOf(result) { return result?.cart ?? { items: [], groups: [], total: 0, count: 0 }; }
function amountFor(item) { return Number(item.subtotal ?? (item.dish?.price ?? 0) * (item.quantity ?? 1)); }
function readQuantity(message) {
  const number = message.match(/\b(?:make it|change it to|set it to|update it to|quantity to|make that)\s+(\d{1,2})\b/i)?.[1];
  if (number) return Number(number);
  const word = message.match(/\b(?:make it|change it to|set it to|update it to|make that)\s+(one|two|three|four|five|six|seven|eight|nine|ten)\b/i)?.[1];
  return word ? NUMBER_WORDS[word] : null;
}
function readRequestedQuantity(message) {
  const match = message.match(/\b(?:add|order|get|want|i want|i would like|i'd like|bring me|can i get|for)\s+(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/i)?.[1]?.toLowerCase();
  return match ? (Number(match) || NUMBER_WORDS[match]) : 1;
}
function isAffirmative(message) { return /^(?:yes|yes please|yes[, ]+(?:please[, ]+)?(?:confirm|place it|go ahead)|confirm|confirm order|place it|place the order|order now|looks good|go ahead|proceed)[.! ]*$/i.test(message.trim()); }
function cartItemMatch(cart, query) {
  const target = normalize(query);
  if (!target) return [];
  return cart.items.filter((item) => normalize(item.dish?.name).includes(target) || target.includes(normalize(item.dish?.name)));
}
function summary(value) {
  const serialized = JSON.stringify(value);
  return serialized.length > 280 ? `${serialized.slice(0, 280)}…` : serialized;
}

export async function runGenieTurn(previous, rawMessage, { toolCall, onActivity = () => {}, onCart = () => {} }) {
  const state = clone(previous);
  const message = String(rawMessage).trim();
  const activities = [];
  const call = async (name, args = {}) => {
    const activity = { name, status: "running", argumentNames: Object.keys(args) };
    activities.push(activity); onActivity([...activities]);
    try {
      const data = await toolCall(name, args);
      activity.status = "complete"; activity.result = name === "confirm_order" ? `${data.orders?.length ?? 0} order(s) confirmed` : summary(data); onActivity([...activities]);
      return data;
    } catch (error) {
      activity.status = "failed"; activity.result = error.message; onActivity([...activities]);
      throw error;
    }
  };
  const refreshCart = async () => {
    const result = await call("get_cart");
    state.cart = cartOf(result);
    onCart(state.cart);
    return state.cart;
  };
  try {
  const activePreview = state.pendingPreview;
  state.pendingPreview = null;
  if (activePreview && isAffirmative(message)) {
    let order;
    try {
      order = await call("confirm_order", { previewId: activePreview.previewId, confirmed: true });
    } catch (error) {
      try { await refreshCart(); } catch { /* Keep the existing snapshot and show the MCP error. */ }
      return { state, reply: `I could not confirm that preview (${error.message}). The preview is cleared; please review a fresh preview before confirming.`, activities };
    }
    state.lastDishId = null;
    let refreshNote = "";
    try { await refreshCart(); } catch { refreshNote = " I couldn’t refresh the cart panel yet."; }
    const statuses = [];
    for (const placedOrder of order.orders ?? []) {
      const orderId = placedOrder._id ?? placedOrder.id;
      if (!/^[a-f\d]{24}$/i.test(String(orderId ?? ""))) continue;
      try {
        const statusResult = await call("get_order_status", { orderId: String(orderId) });
        statuses.push(statusResult.order?.status ?? "placed");
      } catch { statuses.push("status lookup unavailable"); }
    }
    return { state, reply: `Your order is confirmed${statuses.length ? ` (status: ${[...new Set(statuses)].join(", ")})` : ""}. You can follow it from My orders.${refreshNote}`, activities, order };
  }
  if (!activePreview && isAffirmative(message)) {
    return { state, reply: "I need to show you a current itemized preview first. Say ‘preview my order’ when you’re ready.", activities };
  }
  const changedAfterPreview = Boolean(activePreview);
  if (state.awaitingAddress) {
    state.deliveryAddress = message.slice(0, 500);
    state.awaitingAddress = false;
    try { await refreshCart(); } catch { /* The preview endpoint remains authoritative. */ }
    return await makePreview(state, call, refreshCart, activities, changedAfterPreview);
  }
  state.constraints = updateConstraints(state, message);
  if (state.constraints.requestedDiet === "vegan") return { state, reply: "I can’t verify vegan compatibility from the available menu data, so I won’t recommend or add a dish as vegan-safe.", activities };
  if (state.constraints.dietConflict) return { state, reply: "That diet request conflicts with the dietary preference saved on your account. I won’t search or change your basket until you make a compatible request or update your saved profile.", activities };
  try {
    await refreshCart();
  } catch (error) {
    return { state, reply: `I can’t reach the MCP cart tools right now (${error.message}). Please try again.`, activities };
  }

  if (state.pendingCandidates) {
    const pending = state.pendingCandidates;
    const selected = pending.candidates.find((dish, index) => String(index + 1) === message.trim() || normalize(dish.name) === normalize(message));
    if (selected) {
      state.pendingCandidates = null;
      return await addSelected(state, selected, pending.quantity, call, refreshCart, activities, changedAfterPreview, pending.replaceDishId);
    }
    state.pendingCandidates = null;
  }
  if (state.pendingRestaurants) {
    const restaurants = state.pendingRestaurants;
    const selected = restaurants.find((restaurant, index) => String(index + 1) === message.trim() || normalize(restaurant.name) === normalize(message));
    state.pendingRestaurants = null;
    if (selected && state.pendingReplacement) {
      const pending = state.pendingReplacement;
      state.pendingReplacement = null;
      state.preferredRestaurant = { id: selected.id, name: selected.name };
      await call("get_restaurant_menu", { restaurantId: selected.id, page: 1, limit: 20 });
      return await findDishOptions(state, pending.term, pending.quantity, call, refreshCart, activities, changedAfterPreview, pending.replaceDishId);
    }
    if (selected) return await selectRestaurant(state, selected, call, activities);
    state.pendingReplacement = null;
  }

  if (/\b(?:cart|basket)\b/i.test(message) && !/\b(?:add|remove|replace|swap|change|make it|quantity)\b/i.test(message)) {
    const list = state.cart.items.map((item) => `${item.quantity} × ${item.dish?.name ?? item.dishId}`).join(", ");
    return { state, reply: state.cart.items.length ? `Your basket has ${list}. Current total: ₹${state.cart.total}.` : "Your basket is empty right now.", activities };
  }

  if (/\b(?:preview|checkout|show (?:me )?(?:the )?(?:total|bill)|place order|order now|ready to order)\b/i.test(message)) {
    return await makePreview(state, call, refreshCart, activities, changedAfterPreview);
  }

  const replacement = message.match(/\b(?:replace|swap|substitute)\s+(.+?)\s+(?:with|for)\s+(.+)$/i);
  if (replacement) {
    const oldMatches = cartItemMatch(state.cart, replacement[1]);
    const oldItem = oldMatches.length === 1 ? oldMatches[0] : state.cart.items.find((item) => item.dishId === state.lastDishId);
    if (!oldItem) return { state, reply: "Which cart item should I replace? Mention its dish name so I can keep the other items unchanged.", activities };
    let newTerm = replacement[2];
    const destination = newTerm.match(/\b(?:at|from)\s+(.+)$/i);
    if (destination) {
      const found = await call("search_restaurants", { search: destination[1].trim(), city: state.constraints.city || undefined, page: 1, limit: 10 });
      const open = (found.data ?? []).filter((restaurant) => restaurant.is_open === true);
      if (open.length !== 1) {
        state.pendingRestaurants = open.slice(0, 5);
        state.pendingReplacement = open.length ? { replaceDishId: oldItem.dishId, term: newTerm, quantity: Number(oldItem.quantity) || 1 } : null;
        return { state, reply: open.length ? "I found more than one open destination restaurant. Choose one, then I’ll use its menu for the replacement." : "I couldn’t find that open restaurant, so I left your basket unchanged.", activities, restaurants: state.pendingRestaurants };
      }
      state.preferredRestaurant = { id: open[0].id, name: open[0].name };
      newTerm = newTerm.slice(0, destination.index).trim();
      await call("get_restaurant_menu", { restaurantId: open[0].id, page: 1, limit: 20 });
    }
    return await findDishOptions(state, newTerm, Number(oldItem.quantity) || 1, call, refreshCart, activities, changedAfterPreview, oldItem.dishId);
  }

  if (/\b(?:remove|delete|take out)\b/i.test(message)) {
    const term = message.replace(/^.*?\b(?:remove|delete|take out)\b/i, "").trim();
    const matches = cartItemMatch(state.cart, term);
    if (matches.length !== 1) return { state, reply: matches.length ? "I found more than one matching cart item. Which one should I remove?" : "I couldn’t match that to a cart item. Tell me the dish name shown in the cart.", activities };
    await call("remove_from_cart", { dishId: matches[0].dishId });
    const cart = await refreshCart();
    return { state, reply: `Removed ${matches[0].dish?.name ?? "the item"}. Your basket is now ₹${cart.total}.`, activities };
  }

  const quantity = readQuantity(message);
  if (quantity !== null) {
    const item = state.cart.items.find((entry) => entry.dishId === state.lastDishId) ?? (state.cart.items.length === 1 ? state.cart.items[0] : null);
    if (!item) return { state, reply: "Which dish should I change the quantity for? Name it, or make sure it is the only item in your cart.", activities };
    if (quantity < 1 || quantity > 99) return { state, reply: "Quantity must be from 1 to 99.", activities };
    const nextTotal = state.cart.total - amountFor(item) + Number(item.dish?.price ?? 0) * quantity;
    if (state.constraints.budget !== null && nextTotal > state.constraints.budget) return { state, reply: `That quantity would bring the basket to ₹${nextTotal}, over your ₹${state.constraints.budget} total budget.`, activities };
    await call("update_cart_item", { dishId: item.dishId, quantity });
    const cart = await refreshCart();
    return { state, reply: `Updated ${item.dish?.name ?? "the item"} to ${quantity}. Basket total: ₹${cart.total}.`, activities };
  }

  const restaurantMatch = message.match(/\b(?:switch to|change (?:the )?restaurant to|from|at)\s+(?:the\s+)?(.+?)(?:\s+(?:for|with|and)\s+.+)?$/i);
  if (restaurantMatch && /\b(?:restaurant|cafe|café|switch to|change (?:the )?restaurant to)\b/i.test(message)) {
    const restaurantSearch = restaurantMatch[1].replace(/\b(?:restaurant|cafe|café)$/i, "").trim();
    const results = await call("search_restaurants", { search: restaurantSearch, city: state.constraints.city || undefined, page: 1, limit: 10 });
    const restaurants = (results.data ?? []).filter((restaurant) => restaurant.is_open === true);
    if (!restaurants.length) return { state, reply: "I couldn’t find an open match for that restaurant. Try another name or city.", activities };
    if (restaurants.length !== 1) {
      state.pendingRestaurants = restaurants.slice(0, 5);
      return { state, reply: `I found ${state.pendingRestaurants.length} open restaurants matching that. Which name do you mean?`, activities, restaurants: state.pendingRestaurants };
    }
    return await selectRestaurant(state, restaurants[0], call, activities);
  }

  if (state.preferredRestaurant && /\b(?:menu|what do they have|what can i get)\b/i.test(message)) {
    return await selectRestaurant(state, state.preferredRestaurant, call, activities);
  }
  if (/\b(?:restaurants?|places to eat|food places)\b/i.test(message)) {
    const result = await call("search_restaurants", { city: state.constraints.city || undefined, page: 1, limit: 10 });
    const restaurants = (result.data ?? []).filter((restaurant) => restaurant.is_open === true).slice(0, 5);
    if (!restaurants.length) return { state, reply: "I couldn’t find an open restaurant for those preferences. Try another city or cuisine.", activities };
    if (restaurants.length === 1) return await selectRestaurant(state, restaurants[0], call, activities);
    state.pendingRestaurants = restaurants;
    return { state, reply: "Here are open restaurants that match. Choose one by number or name and I’ll check its menu.", activities, restaurants };
  }

  const term = stripConstraintText(message).replace(/\b(?:add|order|get|want|bring me|can i get|for)\s+(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi, " ").replace(/^\s*(?:\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten)\s+/i, "").trim();
  if (!term || /^(?:nice|good|anything|whatever|hungry|dinner|lunch|breakfast)$/i.test(term)) {
    return { state, reply: "What dish or cuisine sounds good? You can also mention spice, a total budget, or ingredients to avoid. I’ll keep your saved restrictions in force.", activities };
  }
  return await findDishOptions(state, term, readRequestedQuantity(message), call, refreshCart, activities, changedAfterPreview);
  } catch (error) {
    return { state, reply: `That MCP action did not complete (${error.message}). I cleared any pending confirmation. Check the tool activity and basket before continuing.`, activities };
  }
}

async function findDishOptions(state, term, quantity, call, refreshCart, activities, changedAfterPreview, replaceDishId = null) {
  const basketBase = state.cart.total - (replaceDishId ? amountFor(state.cart.items.find((item) => item.dishId === replaceDishId) ?? {}) : 0);
  const remaining = state.constraints.budget === null ? undefined : Math.max(0, state.constraints.budget - basketBase);
  const types = allowedTypes(state.constraints);
  if (!types.length) return { state, reply: "That diet request conflicts with your saved dietary preference, so I won’t search or add a dish for it.", activities };
  if (state.constraints.requestedDiet === "vegan") return { state, reply: "I can’t verify vegan compatibility from the menu data, so I won’t recommend or add a dish as vegan-safe.", activities };
  const args = {
    search: term,
    ...(state.preferredRestaurant ? { restaurantId: state.preferredRestaurant.id } : {}),
    ...(types.length === 1 ? { vegType: types[0] } : {}),
    ...(state.constraints.allergens.length ? { allergens: state.constraints.allergens } : {}),
    ...(remaining === undefined ? {} : { maxPrice: remaining / quantity }),
    page: 1,
    limit: 20,
  };
  const results = await call("search_dishes", args);
  const candidates = safeCandidates(results.data ?? [], state.constraints).filter((dish) => remaining === undefined || Number(dish.price) * quantity <= remaining);
  if (!candidates.length) return { state, reply: state.constraints.budget !== null && remaining <= 0 ? `Your current basket leaves no room under the ₹${state.constraints.budget} total budget.` : "I couldn’t find a dish that matches your restrictions and remaining basket budget. Want to try another dish or adjust the items?", activities };
  const exact = candidates.filter((dish) => normalize(dish.name) === normalize(term));
  const shortlist = exact.length === 1 ? exact : candidates.slice(0, 5);
  if (shortlist.length !== 1) {
    state.pendingCandidates = { candidates: shortlist, quantity, replaceDishId, term };
    return { state, reply: `I found ${shortlist.length} matching dishes. Choose one by number or exact name, and I’ll check the full basket total before adding it.`, activities, candidates: shortlist };
  }
  return await addSelected(state, shortlist[0], quantity, call, refreshCart, activities, changedAfterPreview, replaceDishId);
}

async function selectRestaurant(state, restaurant, call, activities) {
  state.preferredRestaurant = { id: restaurant.id, name: restaurant.name };
  const menu = await call("get_restaurant_menu", { restaurantId: restaurant.id, page: 1, limit: 20 });
  const options = safeCandidates(menu.data ?? [], state.constraints).slice(0, 5);
  state.pendingCandidates = { candidates: options, quantity: 1, replaceDishId: null, term: "restaurant menu" };
  return { state, reply: options.length ? `I switched the menu search to ${restaurant.name}. Choose a safe dish by number or name. Existing basket items remain until you ask me to remove or replace them.` : `${restaurant.name} has no menu items I can verify against your saved restrictions.`, activities };
}

async function addSelected(state, dish, quantity, call, refreshCart, activities, changedAfterPreview, replaceDishId) {
  if (!safeCandidates([dish], state.constraints).length) return { state, reply: "That selection no longer passes your current diet, allergen, or spice restrictions. I did not change the basket. Please search again.", activities };
  const oldItem = replaceDishId ? state.cart.items.find((item) => item.dishId === replaceDishId) : null;
  const nextTotal = state.cart.total - (oldItem ? amountFor(oldItem) : 0) + Number(dish.price) * quantity;
  if (state.constraints.budget !== null && nextTotal > state.constraints.budget) return { state, reply: `Adding ${dish.name} would make the basket ₹${nextTotal}, over your ₹${state.constraints.budget} total budget.`, activities };
  if (oldItem) {
    const previousReplacement = state.cart.items.find((item) => item.dishId === dish.id);
    await call("remove_from_cart", { dishId: oldItem.dishId });
    try {
      await call("add_to_cart", { dishId: dish.id, quantity });
    } catch (error) {
      let current = await refreshCart().catch(() => state.cart);
      const changedCandidate = current.items.find((item) => item.dishId === dish.id);
      if (previousReplacement && changedCandidate) await call("update_cart_item", { dishId: dish.id, quantity: previousReplacement.quantity }).catch(() => {});
      else if (!previousReplacement && changedCandidate) await call("remove_from_cart", { dishId: dish.id }).catch(() => {});
      current = await refreshCart().catch(() => current);
      if (!current.items.some((item) => item.dishId === oldItem.dishId)) await call("add_to_cart", { dishId: oldItem.dishId, quantity: oldItem.quantity }).catch(() => {});
      await refreshCart().catch(() => {});
      return { state, reply: `The substitute was unavailable (${error.message}); I tried to restore the previous cart item. Please check the cart panel.`, activities };
    }
  } else {
    await call("add_to_cart", { dishId: dish.id, quantity });
  }
  state.lastDishId = dish.id;
  state.pendingCandidates = null;
  const cart = await refreshCart();
  const changedNotice = changedAfterPreview ? " The previous preview and any approval were cleared; this changed basket needs a fresh preview." : "";
  return { state, reply: `Added ${quantity} × ${dish.name} from ${dish.restaurant_id} to your basket. Basket total: ₹${cart.total}.${changedNotice}`, activities };
}

async function makePreview(state, call, refreshCart, activities, changedAfterPreview) {
  const address = state.deliveryAddress || "";
  if (!address.trim()) {
    state.awaitingAddress = true;
    return { state, reply: "What delivery address should I use for the preview?", activities };
  }
  try {
    const preview = await call("preview_order", {
      deliveryAddress: address,
      paymentMethod: "cod",
      dietaryRestrictions: {
        ...(state.constraints.requestedDiet ? { diet: state.constraints.requestedDiet } : { diet: state.constraints.profileDiet }),
        excludedAllergens: state.constraints.allergens,
        ...(state.constraints.budget === null ? {} : { maxTotal: state.constraints.budget }),
        ...(state.constraints.spicePreference ? { spicePreference: state.constraints.spicePreference } : {}),
      },
    });
    state.pendingPreview = preview.availability ? preview : null;
    const note = changedAfterPreview ? " The earlier preview was discarded; this is a new preview that needs its own approval." : " Review every line below, then explicitly confirm if it is correct.";
    return { state, reply: preview.availability ? `Here is the current itemized preview.${note}` : "This basket cannot be confirmed as shown. Review the unavailable or restricted items below, make changes, then request a new preview.", activities, preview };
  } catch (error) {
    state.pendingPreview = null;
    try { await refreshCart(); } catch { /* Keep the last available cart state. */ }
    return { state, reply: `I couldn’t prepare a safe order preview (${error.message}). The cart is refreshed if MCP is available; please review it and try again.`, activities };
  }
}
