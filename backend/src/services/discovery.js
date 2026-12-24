function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function textMatch(value, exact = false) {
  const escaped = escapeRegex(value);
  return new RegExp(exact ? `^${escaped}$` : escaped, "i");
}

export function buildRestaurantFilter(filters) {
  const query = {};
  if (filters.search) {
    query.name = textMatch(filters.search);
  }
  if (filters.city) {
    query.city = textMatch(filters.city, true);
  }
  if (filters.cuisine) {
    query.cuisine = textMatch(filters.cuisine, true);
  }
  if (filters.minRating !== undefined || filters.maxRating !== undefined) {
    query.rating = {};
    if (filters.minRating !== undefined) {
      query.rating.$gte = filters.minRating;
    }
    if (filters.maxRating !== undefined) {
      query.rating.$lte = filters.maxRating;
    }
  }
  return query;
}

export function buildDishFilter(filters) {
  const query = {};
  if (filters.search) {
    query.name = textMatch(filters.search);
  }
  if (filters.restaurantId) {
    query.restaurant_id = filters.restaurantId;
  }
  if (filters.vegType) {
    query.veg_type = filters.vegType;
  } else if (filters.vegetarian === true) {
    query.veg_type = "veg";
  } else if (filters.vegetarian === false) {
    query.veg_type = { $in: ["egg", "nonveg"] };
  }
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    query.price = {};
    if (filters.minPrice !== undefined) {
      query.price.$gte = filters.minPrice;
    }
    if (filters.maxPrice !== undefined) {
      query.price.$lte = filters.maxPrice;
    }
  }
  if (filters.allergens?.length) {
    query.allergens = { $type: "array", $nin: filters.allergens };
  }
  return query;
}

export async function listPage(Model, filter, { page, limit, sortBy, order }) {
  const sort = { [sortBy]: order, id: 1 };
  const [data, total] = await Promise.all([
    Model.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Model.countDocuments(filter),
  ]);
  return {
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  };
}
