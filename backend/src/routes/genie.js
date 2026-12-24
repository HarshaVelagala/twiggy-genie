import { Router } from "express";
import authenticate from "../middleware/authenticate.js";
import { forwardMcpRequest } from "../controllers/genie.js";

const router = Router();
router.post("/mcp", authenticate, forwardMcpRequest);
export default router;
