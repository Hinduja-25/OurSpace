import { registerChannel } from "../services/notifications/channels.js";
import { socketAuth } from "./socketAuth.js";

// Live notification delivery. Every signed-in tab connects to this namespace
// (independently of any board) and joins a room for its user, so a
// notification reaches all of that user's tabs wherever they are in the app.
//
// The browser shares one connection between this namespace and the board
// namespace. Notifications are already stored before they are sent, so a tab
// that was offline simply fetches them when it reconnects.

export const NOTIFICATIONS_NAMESPACE = "/notifications";
export const userRoom = (userId) => `user:${userId}`;

// setTimeout fires immediately for delays above this.
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

const EVENTS = {
  created: "notification:new",
  updated: "notification:update",
  deleted: "notification:delete",
  readAll: "notification:read-all",
};

const payloadOf = (event) => {
  switch (event.kind) {
    case "created":
    case "updated":
      return { notification: event.notification, unreadCount: event.unreadCount };
    case "deleted":
      return { id: event.notificationId, unreadCount: event.unreadCount };
    default:
      return { unreadCount: event.unreadCount };
  }
};

export const initNotificationSocket = (io) => {
  const namespace = io.of(NOTIFICATIONS_NAMESPACE);
  namespace.use(socketAuth);

  namespace.on("connection", (socket) => {
    const expiresIn = socket.data.tokenExpiresAt - Date.now();
    if (expiresIn <= 0) {
      socket.emit("session:expired");
      socket.disconnect(true);
      return;
    }

    socket.join(userRoom(socket.data.user.id));

    // The connection must not outlive the session it was opened with.
    const timer = setTimeout(() => {
      socket.emit("session:expired");
      socket.disconnect(true);
    }, Math.min(expiresIn, MAX_TIMEOUT_MS));
    socket.on("disconnect", () => clearTimeout(timer));
  });

  const unregister = registerChannel({
    name: "socket",
    deliver: (event) => {
      const name = EVENTS[event.kind];
      if (name && event.userId) namespace.to(userRoom(event.userId)).emit(name, payloadOf(event));
    },
  });

  return { namespace, unregister };
};
