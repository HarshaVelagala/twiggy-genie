import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import { aiRateLimit } from "../middleware/rateLimit.js";
import { recommend } from "../controllers/ai.js";

const router = Router();

router.post("/recommend", authenticate, aiRateLimit, recommend);

export default router;
