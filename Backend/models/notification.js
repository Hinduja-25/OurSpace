import mongoose from "mongoose";
import { ACTION_KINDS, ACTION_STATUSES, NOTIFICATION_TYPE_LIST } from "../shared/notifications.js";

// Notifications are kept for this long, then removed by MongoDB.
export const NOTIFICATION_TTL_DAYS = 90;

// One in-app notification for one recipient. Stored even when the recipient
// is offline; delivered live over Socket.IO when they are connected.
const notificationSchema = new mongoose.Schema(
  {
    // The only user who may read, update or delete it.
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    type: { type: String, enum: NOTIFICATION_TYPE_LIST, required: true },

    // Stored as an ID only: the board may be deleted later.
    boardId: { type: mongoose.Schema.Types.ObjectId, default: null },

    // Who caused it. The name is copied so it still reads well if the
    // account is deleted.
    actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actorName: { type: String, default: "" },

    // Small, type-specific details such as boardTitle and role.
    data: { type: mongoose.Schema.Types.Mixed, default: {} },

    // Something the recipient can act on (an invitation or access request).
    action: {
      type: new mongoose.Schema(
        {
          kind: { type: String, enum: Object.values(ACTION_KINDS), required: true },
          refId: { type: mongoose.Schema.Types.ObjectId, required: true },
          status: { type: String, enum: ACTION_STATUSES, default: "pending" },
        },
        { _id: false }
      ),
      default: null,
    },

    readAt: { type: Date, default: null },

    // When the event last happened. A repeated event (same dedupeKey)
    // refreshes this instead of creating a second notification.
    occurredAt: { type: Date, default: Date.now },

    // Identifies the event for de-duplication, unique per recipient.
    dedupeKey: { type: String, required: true },
  },
  { timestamps: true, minimize: false }
);

notificationSchema.index({ userId: 1, dedupeKey: 1 }, { unique: true });
notificationSchema.index({ userId: 1, occurredAt: -1, _id: -1 });
notificationSchema.index({ userId: 1, readAt: 1 });
notificationSchema.index({ "action.kind": 1, "action.refId": 1 });
notificationSchema.index({ occurredAt: 1 }, { expireAfterSeconds: NOTIFICATION_TTL_DAYS * 24 * 3600 });

export const serializeNotification = (n) => ({
  id: n._id.toString(),
  type: n.type,
  boardId: n.boardId ? n.boardId.toString() : null,
  actor: n.actorId ? { id: n.actorId.toString(), name: n.actorName } : null,
  data: n.data ?? {},
  action: n.action ? { kind: n.action.kind, id: n.action.refId.toString(), status: n.action.status } : null,
  read: Boolean(n.readAt),
  occurredAt: n.occurredAt,
  createdAt: n.createdAt,
});

const Notification = mongoose.model("Notification", notificationSchema);

export default Notification;
