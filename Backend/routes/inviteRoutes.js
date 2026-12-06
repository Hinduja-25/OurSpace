import express from "express";
import { protect } from "../middlewares/authMiddleware.js";
import { inviteLimiter } from "../middlewares/rateLimits.js";
import { validate } from "../middlewares/validate.js";
import { previewInvite, acceptInvite } from "../controllers/inviteController.js";
import { inviteTokenParams } from "../validation/board.js";

const router = express.Router();

router.use(protect, inviteLimiter);

router.get("/:token", validate({ params: inviteTokenParams }), previewInvite);
router.post("/:token/accept", validate({ params: inviteTokenParams }), acceptInvite);

export default router;
