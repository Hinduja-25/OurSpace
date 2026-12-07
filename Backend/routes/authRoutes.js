import express from "express";
import { registerUser, loginUser, logoutUser, getCurrentUser, createSocketTicket } from "../controllers/authController.js";
import { protect } from "../middlewares/authMiddleware.js";
import { authLimiter } from "../middlewares/rateLimits.js";
import { validate } from "../middlewares/validate.js";
import { registerSchema, loginSchema } from "../validation/auth.js";

const router = express.Router();

router.post("/register", authLimiter, validate({ body: registerSchema }), registerUser);
router.post("/login", authLimiter, validate({ body: loginSchema }), loginUser);
router.post("/logout", logoutUser);
router.get("/me", protect, getCurrentUser);
router.post("/socket-ticket", protect, createSocketTicket);

export default router;
