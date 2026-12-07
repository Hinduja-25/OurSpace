import express from "express";
import { protect } from "../middlewares/authMiddleware.js";
import { getAiStatus } from "../controllers/aiController.js";

// Board-specific AI requests live under /api/boards/:id/ai (boardRoutes.js).
const router = express.Router();

router.get("/status", protect, getAiStatus);

export default router;
