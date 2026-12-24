import { Router } from "express";
import { getDish, listDishes } from "../controllers/dishes.js";

const router = Router();

router.get("/", listDishes);
router.get("/:id", getDish);

export default router;
