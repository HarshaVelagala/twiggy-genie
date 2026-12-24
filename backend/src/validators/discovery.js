const supportedVegTypes = new Set(["veg", "egg", "nonveg"]);
const supportedAllergens = new Set([
  "dairy",
  "egg",
  "gluten",
  "peanut",
  "shellfish",
  "soy",
  "tree_nut",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function rejectUnknownFields(query, allowedFields) {
  return Object.keys(query).find((field) => !allowedFields.has(field));
}

function readText(value, field, maxLength = 100) {
  if (value === undefined) {
    return { value: undefined };
  }
  if (typeof value !== "string" || value.trim().length === 0 || value.trim().length > maxLength) {
    return { error: `Invalid ${field} query parameter` };
  }
  return { value: value.trim() };
}

function readNumber(value, field, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (value === undefined) {
    return { value: undefined };
  }
  if (
    typeof value !== "string" ||
    !/^(?:\d+(?:\.\d+)?|\.\d+)$/.test(value) ||
    !Number.isFinite(Number(value)) ||
    Number(value) < min ||
    Number(value) > max
  ) {
    return { error: `Invalid ${field} query parameter` };
  }
  return { value: Number(value) };
}

function readPagination(query) {
  const parsed = {};
  for (const [field, defaultValue, maximum] of [
    ["page", 1, Number.MAX_SAFE_INTEGER],
    ["limit", 20, 100],
  ]) {
    const raw = query[field];
    if (raw === undefined) {
      parsed[field] = defaultValue;
      continue;
    }
    if (
      typeof raw !== "string" ||
      !/^\d+$/.test(raw) ||
      Number(raw) < 1 ||
      Number(raw) > maximum
    ) {
      return { error: `Invalid ${field} query parameter` };
    }
    parsed[field] = Number(raw);
  }
  return { value: parsed };
}

function readSort(query, allowedFields, defaultField) {
  const sortBy = query.sortBy ?? defaultField;
  const order = query.order ?? "desc";
  if (
    typeof sortBy !== "string" ||
    !allowedFields.has(sortBy) ||
    (order !== "asc" && order !== "desc")
  ) {
    return { error: "Invalid sorting query parameters" };
  }
  return { value: { sortBy, order: order === "asc" ? 1 : -1 } };
}

function validId(value, pattern, field) {
  if (typeof value !== "string" || !pattern.test(value)) {
    return { error: `Invalid ${field}` };
  }
  return { value };
}

export function validateRestaurantId(id) {
  return validId(id, /^R\d{3}$/, "restaurant ID");
}

export function validateDishId(id) {
  return validId(id, /^D\d{4}$/, "dish ID");
}

export function validateRestaurantListQuery(query) {
  const allowedFields = new Set([
    "search",
    "city",
    "cuisine",
    "minRating",
    "maxRating",
    "sortBy",
    "order",
    "page",
    "limit",
  ]);
  if (!isRecord(query)) {
    return { error: "Invalid restaurant query parameters" };
  }
  const unknownField = rejectUnknownFields(query, allowedFields);
  if (unknownField) {
    return { error: `Unsupported restaurant query parameter: ${unknownField}` };
  }

  const search = readText(query.search, "search");
  const city = readText(query.city, "city");
  const cuisine = readText(query.cuisine, "cuisine");
  const minRating = readNumber(query.minRating, "minRating", { max: 5 });
  const maxRating = readNumber(query.maxRating, "maxRating", { max: 5 });
  const pagination = readPagination(query);
  const sort = readSort(query, new Set(["rating", "name"]), "rating");
  for (const result of [search, city, cuisine, minRating, maxRating, pagination, sort]) {
    if (result.error) {
      return { error: result.error };
    }
  }
  if (
    minRating.value !== undefined &&
    maxRating.value !== undefined &&
    minRating.value > maxRating.value
  ) {
    return { error: "minRating cannot exceed maxRating" };
  }

  return {
    value: {
      search: search.value,
      city: city.value,
      cuisine: cuisine.value,
      minRating: minRating.value,
      maxRating: maxRating.value,
      ...pagination.value,
      ...sort.value,
    },
  };
}

export function validateDishListQuery(query) {
  const allowedFields = new Set([
    "search",
    "restaurantId",
    "category",
    "vegetarian",
    "vegType",
    "minPrice",
    "maxPrice",
    "allergens",
    "sortBy",
    "order",
    "page",
    "limit",
  ]);
  if (!isRecord(query)) {
    return { error: "Invalid dish query parameters" };
  }
  if (query.category !== undefined) {
    return {
      error: "Category filtering is unavailable because the dataset has no category field",
    };
  }
  if (query.diet === "vegan" || query.vegan !== undefined) {
    return {
      error: "Vegan filtering is unavailable because the dataset does not identify vegan dishes",
    };
  }
  const unknownField = rejectUnknownFields(query, allowedFields);
  if (unknownField) {
    return { error: `Unsupported dish query parameter: ${unknownField}` };
  }

  const search = readText(query.search, "search");
  const restaurantId =
    query.restaurantId === undefined
      ? { value: undefined }
      : validId(query.restaurantId, /^R\d{3}$/, "restaurant ID");
  const minPrice = readNumber(query.minPrice, "minPrice");
  const maxPrice = readNumber(query.maxPrice, "maxPrice");
  const pagination = readPagination(query);
  const sort = readSort(query, new Set(["price"]), "price");
  for (const result of [search, restaurantId, minPrice, maxPrice, pagination, sort]) {
    if (result.error) {
      return { error: result.error };
    }
  }
  if (
    minPrice.value !== undefined &&
    maxPrice.value !== undefined &&
    minPrice.value > maxPrice.value
  ) {
    return { error: "minPrice cannot exceed maxPrice" };
  }

  let vegetarian;
  if (query.vegetarian !== undefined) {
    if (query.vegetarian !== "true" && query.vegetarian !== "false") {
      return { error: "vegetarian must be true or false" };
    }
    vegetarian = query.vegetarian === "true";
  }
  let vegType;
  if (query.vegType !== undefined) {
    if (
      typeof query.vegType !== "string" ||
      !supportedVegTypes.has(query.vegType)
    ) {
      return { error: "vegType must be veg, egg, or nonveg" };
    }
    vegType = query.vegType;
  }
  if (vegetarian !== undefined && vegType !== undefined) {
    return { error: "Use vegetarian or vegType, not both" };
  }

  let allergens;
  if (query.allergens !== undefined) {
    if (typeof query.allergens !== "string") {
      return { error: "Invalid allergens query parameter" };
    }
    allergens = [...new Set(query.allergens.split(",").map((value) => value.trim().toLowerCase()))];
    if (
      allergens.some(
        (allergen) => !allergen || !supportedAllergens.has(allergen),
      )
    ) {
      return { error: "Allergens must match values present in the dataset" };
    }
  }

  return {
    value: {
      search: search.value,
      restaurantId: restaurantId.value,
      vegetarian,
      vegType,
      minPrice: minPrice.value,
      maxPrice: maxPrice.value,
      allergens,
      ...pagination.value,
      ...sort.value,
    },
  };
}

