import Dish from "../models/dish.js";
import Restaurant from "../models/restaurant.js";
import { listPage, buildDishFilter, buildRestaurantFilter } from "../services/discovery.js";
import {
  validateDishListQuery,
  validateRestaurantId,
  validateRestaurantListQuery,
} from "../validators/discovery.js";

export async function listRestaurants(request, response, next) {
  const validation = validateRestaurantListQuery(request.query);
  if (validation.error) {
    return response.status(400).json({ error: validation.error });
  }

  try {
    const result = await listPage(
      Restaurant,
      buildRestaurantFilter(validation.value),
      validation.value,
    );
    return response.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function getRestaurant(request, response, next) {
  const validation = validateRestaurantId(request.params.id);
  if (validation.error) {
    return response.status(400).json({ error: validation.error });
  }

  try {
    const restaurant = await Restaurant.findOne({ id: validation.value }).lean();
    if (!restaurant) {
      return response.status(404).json({ error: "Restaurant not found" });
    }
    return response.status(200).json({ restaurant });
  } catch (error) {
    return next(error);
  }
}

export async function getRestaurantMenu(request, response, next) {
  const idValidation = validateRestaurantId(request.params.id);
  if (idValidation.error) {
    return response.status(400).json({ error: idValidation.error });
  }
  const queryValidation = validateDishListQuery(request.query);
  if (queryValidation.error) {
    return response.status(400).json({ error: queryValidation.error });
  }
  if (
    queryValidation.value.restaurantId &&
    queryValidation.value.restaurantId !== idValidation.value
  ) {
    return response.status(400).json({
      error: "The restaurantId filter must match the restaurant in the URL",
    });
  }

  try {
    const restaurant = await Restaurant.findOne({
      id: idValidation.value,
    }).lean();
    if (!restaurant) {
      return response.status(404).json({ error: "Restaurant not found" });
    }

    const filters = {
      ...queryValidation.value,
      restaurantId: idValidation.value,
    };
    const result = await listPage(
      Dish,
      buildDishFilter(filters),
      filters,
    );
    return response.status(200).json({
      restaurantId: idValidation.value,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}
