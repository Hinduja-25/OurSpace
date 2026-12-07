import { NOTIFICATION_TYPES as T } from "@shared/notifications.js";

// Pure helpers for the notification list (newest first, like the server).

const time = (n) => new Date(n.occurredAt).getTime();

// Ties are broken by ID, as on the server (ObjectId hex sorts by creation).
export const compareNotifications = (a, b) => time(b) - time(a) || (b.id > a.id ? 1 : b.id < a.id ? -1 : 0);

// Inserts or replaces one notification, keeping the order.
export const mergeNotification = (list, notification) =>
  [...list.filter((n) => n.id !== notification.id), notification].sort(compareNotifications);

// Adds an older page, skipping anything already shown (it may have arrived live).
export const appendPage = (list, page) => {
  const seen = new Set(list.map((n) => n.id));
  return [...list, ...page.filter((n) => !seen.has(n.id))].sort(compareNotifications);
};

export const withoutNotification = (list, id) => list.filter((n) => n.id !== id);

export const withRead = (list, id, read) => list.map((n) => (n.id === id ? { ...n, read } : n));

export const allRead = (list) => list.map((n) => (n.read ? n : { ...n, read: true }));

// An answered invitation or request: its buttons go away and it counts as read.
export const withActionStatus = (list, id, status) =>
  list.map((n) => (n.id === id && n.action ? { ...n, read: true, action: { ...n.action, status } } : n));

// After these, the user's list of boards (or their role on one) is different.
const BOARD_LIST_TYPES = new Set([T.ACCESS_APPROVED, T.MEMBER_REMOVED, T.BOARD_DELETED, T.ROLE_CHANGED]);
export const changesMyBoards = (notification) => BOARD_LIST_TYPES.has(notification.type);

export const badgeText = (count) => (count > 99 ? "99+" : String(count));
