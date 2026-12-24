import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import { authRateLimit } from "../middleware/rateLimit.js";
import { getCurrentUser, login, logout, register } from "../controllers/auth.js";

const router = Router();

router.post("/register", authRateLimit, register);
router.post("/login", authRateLimit, login);
router.post("/logout", authRateLimit, logout);
router.get("/me", authenticate, getCurrentUser);

export default router;
