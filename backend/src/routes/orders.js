import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import { checkout, getOrder, listOrders } from "../controllers/orders.js";
const router = Router();
router.use(authenticate);
router.post("/", checkout);
router.get("/", listOrders);
router.get("/:orderId", getOrder);
export default router;
