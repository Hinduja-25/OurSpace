import {
  deleteNotification,
  listNotifications,
  markAllRead,
  setRead,
  unreadCount,
} from "../services/notifications/notificationService.js";

// The signed-in user's own notifications. Every query is scoped to
// req.user.id, so other users' notifications are never visible.

// GET /api/notifications?limit=&cursor=&unread=
export const getNotifications = async (req, res) => {
  const { limit, cursor, unread } = req.valid.query;
  const page = await listNotifications(req.user.id, { limit, cursor, unreadOnly: unread });
  res.status(200).json({ success: true, ...page });
};

// GET /api/notifications/unread-count
export const getUnreadCount = async (req, res) => {
  res.status(200).json({ success: true, unreadCount: await unreadCount(req.user.id) });
};

// PATCH /api/notifications/:notificationId/read { read }
export const updateRead = async (req, res) => {
  const result = await setRead(req.user.id, req.valid.params.notificationId, req.body.read);
  res.status(200).json({ success: true, ...result });
};

// POST /api/notifications/read-all
export const readAll = async (req, res) => {
  const result = await markAllRead(req.user.id);
  res.status(200).json({ success: true, ...result });
};

// DELETE /api/notifications/:notificationId
export const removeNotification = async (req, res) => {
  const result = await deleteNotification(req.user.id, req.valid.params.notificationId);
  res.status(200).json({ success: true, message: "Notification deleted", ...result });
};
