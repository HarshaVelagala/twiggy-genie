import { Router } from "express";
import {
  getRestaurant,
  getRestaurantMenu,
  listRestaurants,
} from "../controllers/restaurants.js";

const router = Router();

router.get("/", listRestaurants);
router.get("/:id/menu", getRestaurantMenu);
router.get("/:id", getRestaurant);

export default router;
