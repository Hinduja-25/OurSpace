import express from "express";
import { protect } from "../middlewares/authMiddleware.js";
import { answerLimiter } from "../middlewares/rateLimits.js";
import { validate } from "../middlewares/validate.js";
import {
  getNotifications,
  getUnreadCount,
  readAll,
  removeNotification,
  updateRead,
} from "../controllers/notificationController.js";
import { acceptInvitation, declineInvitation } from "../controllers/invitationController.js";
import { approveAccessRequest, rejectAccessRequest } from "../controllers/accessRequestController.js";
import {
  accessRequestParams,
  decideAccessSchema,
  invitationParams,
  listNotificationsQuery,
  notificationParams,
  setReadSchema,
} from "../validation/notifications.js";

// /api/notifications — the signed-in user's inbox.
export const notificationRoutes = express.Router();

notificationRoutes.use(protect);
notificationRoutes.get("/", validate({ query: listNotificationsQuery }), getNotifications);
notificationRoutes.get("/unread-count", getUnreadCount);
notificationRoutes.post("/read-all", readAll);
notificationRoutes.patch(
  "/:notificationId/read",
  validate({ params: notificationParams, body: setReadSchema }),
  updateRead
);
notificationRoutes.delete("/:notificationId", validate({ params: notificationParams }), removeNotification);

// /api/invitations — answering an email invitation (the invitee only).
export const invitationRoutes = express.Router();

invitationRoutes.use(protect, answerLimiter);
invitationRoutes.post("/:invitationId/accept", validate({ params: invitationParams }), acceptInvitation);
invitationRoutes.post("/:invitationId/decline", validate({ params: invitationParams }), declineInvitation);

// /api/access-requests — deciding on a request (the board owner only).
export const accessRequestRoutes = express.Router();

accessRequestRoutes.use(protect, answerLimiter);
accessRequestRoutes.post(
  "/:requestId/approve",
  validate({ params: accessRequestParams, body: decideAccessSchema }),
  approveAccessRequest
);
accessRequestRoutes.post("/:requestId/reject", validate({ params: accessRequestParams }), rejectAccessRequest);
