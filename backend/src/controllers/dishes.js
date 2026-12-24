import Dish from "../models/dish.js";
import { buildDishFilter, listPage } from "../services/discovery.js";
import {
  validateDishId,
  validateDishListQuery,
} from "../validators/discovery.js";

export async function listDishes(request, response, next) {
  const validation = validateDishListQuery(request.query);
  if (validation.error) {
    return response.status(400).json({ error: validation.error });
  }

  try {
    const result = await listPage(
      Dish,
      buildDishFilter(validation.value),
      validation.value,
    );
    return response.status(200).json(result);
  } catch (error) {
    return next(error);
  }
}

export async function getDish(request, response, next) {
  const validation = validateDishId(request.params.id);
  if (validation.error) {
    return response.status(400).json({ error: validation.error });
  }

  try {
    const dish = await Dish.findOne({ id: validation.value }).lean();
    if (!dish) {
      return response.status(404).json({ error: "Dish not found" });
    }
    return response.status(200).json({ dish });
  } catch (error) {
    return next(error);
  }
}
