import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";
import {
  explainRecommendations,
  parseFoodRequest,
  validateFoodRequest,
} from "./gemini.js";

const knownAllergens = new Set([
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
]);
const allowedProfileDiets = {
  veg: ["veg"],
  nonveg: ["veg", "egg", "nonveg"],
  eggetarian: ["veg", "egg"],
  jain: ["veg"],
};
const requestDietTypes = {
  veg: ["veg"],
  egg: ["egg"],
  nonveg: ["nonveg"],
  eggetarian: ["veg", "egg"],
  jain: ["veg"],
};
const datasetAllergens = [...knownAllergens];
const allergenMentionPatterns = [
  ["dairy", /\b(?:dairy|milk)\b/gi],
  ["egg", /\beggs?\b/gi],
  ["gluten", /\bgluten\b/gi],
  ["peanut", /\b(?:peanuts?|groundnuts?)\b/gi],
  ["shellfish", /\bshellfish\b/gi],
  ["soy", /\bsoy(?:beans?)?\b/gi],
  ["tree_nut", /\btree[\s_-]+nuts?\b/gi],
];
const exclusionPattern =
  /\b(?:without|no|avoid|exclude|excluding|free\s+of|free\s+from|allergic\s+to|allergy\s+to|do\s+not\s+include|don't\s+include)\b/i;
const budgetPattern =
  /\b(?:under|below|less\s+than|up\s+to|at\s+most|maximum|max|within|budget(?:\s+of|\s+is)?)\s*(?:₹|rs\.?|rupees?)?\s*(\d+(?:\.\d+)?)/gi;
const currencyBudgetPattern = /(?:₹|rs\.?|rupees?)\s*(\d+(?:\.\d+)?)/gi;

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function normalizeAllergen(value) {
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  const aliases = {
    peanuts: "peanut",
    groundnut: "peanut",
    groundnuts: "peanut",
    milk: "dairy",
    tree_nuts: "tree_nut",
  };
  const allergen = aliases[normalized] ?? normalized;
  return knownAllergens.has(allergen) ? allergen : null;
}

function getExplicitlyExcludedAllergens(message) {
  const exclusions = new Set();
  for (const [allergen, pattern] of allergenMentionPatterns) {
    for (const match of message.matchAll(pattern)) {
      const before = message.slice(Math.max(0, match.index - 100), match.index);
      if (exclusionPattern.test(before)) {
        exclusions.add(allergen);
      }
    }
  }
  return [...exclusions];
}

function getExplicitBudgets(message) {
  const values = [];
  for (const pattern of [budgetPattern, currencyBudgetPattern]) {
    pattern.lastIndex = 0;
    for (const match of message.matchAll(pattern)) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= 0 && value <= 1_000_000) {
        values.push(value);
      }
    }
  }
  return values;
}

function resolveDiet(profileDiet, requestedDiet) {
  const profileTypes = allowedProfileDiets[profileDiet];
  if (!profileTypes) {
    return { error: "Your saved dietary preference is not supported by this menu." };
  }
  if (requestedDiet === "vegan") {
    return { error: "Vegan compatibility cannot be verified from the available dish data." };
  }
  const requestedTypes = requestDietTypes[requestedDiet];
  const allowedTypes = requestedTypes
    ? profileTypes.filter((value) => requestedTypes.includes(value))
    : profileTypes;
  if (allowedTypes.length === 0) {
    return { error: "That request conflicts with your saved dietary preference." };
  }
  return {
    allowedTypes,
    jainFriendlyOnly: profileDiet === "jain" || requestedDiet === "jain",
  };
}

function getEffectiveBudget(intent, user, message) {
  const budgets = [
    intent.budget,
    ...getExplicitBudgets(message),
    typeof user.defaultBudget === "number" && user.defaultBudget > 0
      ? user.defaultBudget
      : null,
  ].filter((value) => value !== null && value !== undefined);
  return budgets.length ? Math.min(...budgets) : null;
}

function sameCity(left, right) {
  return (
    typeof left === "string" &&
    typeof right === "string" &&
    left.trim().toLocaleLowerCase() === right.trim().toLocaleLowerCase()
  );
}

function cityIsExplicitlyMentioned(city, message) {
  return (
    typeof city === "string" &&
    city.trim().length > 0 &&
    new RegExp(`\\b${escapeRegex(city.trim())}\\b`, "i").test(message)
  );
}

function isSafeDish(dish, { restaurantsById, city, allowedDietTypes, jainFriendlyOnly, maxPrice, spicePreference, allergens }) {
  const restaurant = restaurantsById.get(dish.restaurant_id);
  if (!restaurant || restaurant.is_open !== true || (city && !sameCity(restaurant.city, city))) {
    return false;
  }
  if (!allowedDietTypes.includes(dish.veg_type)) return false;
  if (jainFriendlyOnly && dish.jain_friendly !== true) return false;
  if (maxPrice !== null && (typeof dish.price !== "number" || dish.price > maxPrice)) return false;
  if (spicePreference === "mild" && dish.spice_level > 2) return false;
  if (spicePreference === "medium" && (dish.spice_level < 2 || dish.spice_level > 3)) return false;
  if (spicePreference === "spicy" && dish.spice_level < 4) return false;
  if (allergens.length > 0) {
    if (!Array.isArray(dish.allergens)) return false;
    const normalizedDishAllergens = dish.allergens.map(normalizeAllergen);
    if (normalizedDishAllergens.some((allergen) => allergen === null || allergens.includes(allergen))) return false;
  }
  return true;
}

function emptyResult(message, filters = {}) {
  return { recommendations: [], message, appliedFilters: filters };
}

function toRestaurantDetails(restaurant) {
  return {
    id: restaurant.id,
    name: restaurant.name,
    city: restaurant.city,
    cuisine: restaurant.cuisine,
    rating: restaurant.rating,
    open_hours: restaurant.open_hours,
    is_open: restaurant.is_open,
    price_band: restaurant.price_band,
  };
}

function toDishDetails(dish) {
  return {
    id: dish.id,
    name: dish.name,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    spice_level: dish.spice_level,
    allergens: dish.allergens,
    price: dish.price,
    prep_minutes: dish.prep_minutes,
    rating: dish.rating,
  };
}

function formatExplanation(reason, dish, filters) {
  switch (reason) {
    case "budget":
      return `Within your ${filters.maxPrice} rupee budget.`;
    case "city":
      return "At an open restaurant in your requested city.";
    case "cuisine":
      return "Matches the cuisine you asked for.";
    case "jain":
      return "Marked Jain-friendly in the menu data.";
    case "rating":
      return `Dish rating: ${dish.rating.toFixed(1)} out of 5.`;
    case "spice":
      return `Matches your ${filters.spicePreference} spice preference.`;
    default:
      return "Matches your saved dietary preference.";
  }
}

export async function recommendDishes({ message, user }) {
  const intent = validateFoodRequest(await parseFoodRequest(message));
  if (/\bvegan\b/i.test(message) || intent.diet === "vegan") {
    return emptyResult(
      "Vegan compatibility cannot be verified from the available dish data.",
    );
  }
  const diet = resolveDiet(user.supportedDiet, intent.diet);
  if (diet.error) {
    return emptyResult(diet.error);
  }

  if (!Array.isArray(user.allergens)) {
    return emptyResult(
      "Your saved allergen restrictions could not be verified, so recommendations were withheld.",
    );
  }
  const profileAllergens = user.allergens;
  const allergens = [
    ...new Set([
      ...profileAllergens.map(normalizeAllergen),
      ...intent.excludedAllergens.map(normalizeAllergen),
      ...getExplicitlyExcludedAllergens(message),
    ]),
  ];
  if (allergens.includes(null)) {
    return emptyResult(
      "A saved allergen is not covered by the available dish data, so recommendations were withheld.",
    );
  }

  const profileCity = typeof user.city === "string" ? user.city.trim() : "";
  const requestedCity = intent.city?.trim() || null;
  const explicitlyRequestedCity = cityIsExplicitlyMentioned(requestedCity, message)
    ? requestedCity
    : null;
  const city = profileCity || explicitlyRequestedCity;
  const cityConflict = Boolean(
    profileCity && explicitlyRequestedCity && !sameCity(profileCity, explicitlyRequestedCity),
  );
  const cuisine = intent.cuisine ?? null;
  const maxPrice = getEffectiveBudget(intent, user, message);
  const appliedFilters = {
    city,
    requestedCity: explicitlyRequestedCity,
    cuisine,
    allowedDietTypes: diet.allowedTypes,
    jainFriendlyOnly: diet.jainFriendlyOnly,
    maxPrice,
    spicePreference: intent.spicePreference,
    excludedAllergens: allergens,
  };

  if (cityConflict) {
    return emptyResult(
      `Your request for ${explicitlyRequestedCity} conflicts with your saved city preference of ${profileCity}.`,
      appliedFilters,
    );
  }

  const restaurantFilter = { is_open: true };
  if (city) {
    restaurantFilter.city = new RegExp(`^${escapeRegex(city)}$`, "i");
  }
  if (cuisine) {
    restaurantFilter.cuisine = new RegExp(`^${escapeRegex(cuisine)}$`, "i");
  }

  const restaurants = await Restaurant.find(restaurantFilter)
    .select("id name city cuisine rating open_hours is_open price_band")
    .lean();
  if (restaurants.length === 0) {
    return emptyResult("No open restaurants match those preferences.", appliedFilters);
  }

  const dishFilter = {
    restaurant_id: { $in: restaurants.map((restaurant) => restaurant.id) },
    veg_type: { $in: diet.allowedTypes },
  };
  if (diet.jainFriendlyOnly) {
    dishFilter.jain_friendly = true;
  }
  if (maxPrice !== null) {
    dishFilter.price = { $lte: maxPrice };
  }
  if (intent.spicePreference === "mild") {
    dishFilter.spice_level = { $lte: 2 };
  } else if (intent.spicePreference === "medium") {
    dishFilter.spice_level = { $gte: 2, $lte: 3 };
  } else if (intent.spicePreference === "spicy") {
    dishFilter.spice_level = { $gte: 4 };
  }
  if (allergens.length > 0) {
    dishFilter.allergens = { $type: "array", $nin: allergens };
    dishFilter.$nor = [
      { allergens: { $elemMatch: { $nin: datasetAllergens } } },
    ];
  }

  const restaurantsById = new Map(
    restaurants.map((restaurant) => [restaurant.id, restaurant]),
  );
  const queriedDishes = await Dish.find(dishFilter)
    .select(
      "id restaurant_id name veg_type jain_friendly spice_level allergens price prep_minutes rating",
    )
    .sort({ rating: -1, id: 1 })
    .limit(12)
    .lean();
  const dishes = queriedDishes.filter((dish) =>
    isSafeDish(dish, {
      restaurantsById,
      city,
      allowedDietTypes: diet.allowedTypes,
      jainFriendlyOnly: diet.jainFriendlyOnly,
      maxPrice,
      spicePreference: intent.spicePreference,
      allergens,
    }),
  );
  if (dishes.length === 0) {
    return emptyResult("No open dishes match those preferences.", appliedFilters);
  }

  const candidates = dishes.map((dish) => {
    const restaurant = restaurantsById.get(dish.restaurant_id);
    const availableReasons = ["diet", "rating"];
    if (city) {
      availableReasons.push("city");
    }
    if (cuisine) {
      availableReasons.push("cuisine");
    }
    if (maxPrice !== null) {
      availableReasons.push("budget");
    }
    if (intent.spicePreference !== "none") {
      availableReasons.push("spice");
    }
    if (diet.jainFriendlyOnly) {
      availableReasons.push("jain");
    }
    return {
      dishId: dish.id,
      vegType: dish.veg_type,
      spiceLevel: dish.spice_level,
      price: dish.price,
      rating: dish.rating,
      availableReasons,
    };
  });
  const explanations = await explainRecommendations(
    {
      cityFilterApplied: Boolean(city),
      cuisineFilterApplied: Boolean(cuisine),
      allowedDietTypes: diet.allowedTypes,
      jainFriendlyOnly: diet.jainFriendlyOnly,
      maxPrice,
      spicePreference: intent.spicePreference,
    },
    candidates,
  );
  const explanationsById = new Map(
    explanations.map(({ dishId, reason }) => [dishId, reason]),
  );
  const recommendations = dishes.map((dish) => {
    const restaurant = restaurantsById.get(dish.restaurant_id);
    return {
      dish: toDishDetails(dish),
      restaurant: toRestaurantDetails(restaurant),
      explanation: formatExplanation(
        explanationsById.get(dish.id),
        dish,
        appliedFilters,
      ),
    };
  });

  return { recommendations, message: "", appliedFilters };
}
