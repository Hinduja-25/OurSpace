import { io } from "socket.io-client";
import { describeNotification } from "@shared/notifications.js";
import { useAuthStore } from "../stores/authStore.js";
import { useNotificationStore } from "../stores/notificationStore.js";
import { toast } from "../stores/toastStore.js";
import { RETRY_CODE, socketOptions, socketUrl } from "./socketUrl.js";

// The signed-in user's live notification feed. One connection per tab,
// opened at sign-in and closed at sign-out, independent of any board. It
// shares the underlying connection with the board socket.
//
// Notifications are stored on the server, so after a reconnect the list is
// simply fetched again: nothing sent while offline is lost.

const NAMESPACE = "/notifications";
const SESSION_CODES = new Set(["SESSION_EXPIRED", "INVALID_TOKEN", "UNAUTHORIZED"]);

let socket = null;

const store = () => useNotificationStore.getState();

const endSession = (code) => {
  disconnectNotifications();
  const auth = useAuthStore.getState();
  if (auth.status !== "authenticated") return;
  auth.clearSession();
  toast.error(code === "SESSION_EXPIRED" ? "Your session expired. Please log in again." : "Please log in again to continue.");
};

export const connectNotifications = () => {
  if (socket) return;

  const base = socketUrl() ?? "";
  const current = io(`${base}${NAMESPACE}`, socketOptions());
  socket = current;

  const on = (event, handler) =>
    current.on(event, (...args) => {
      if (socket === current) handler(...args);
    });

  on("connect", () => store().load());

  on("connect_error", (error) => {
    const code = error?.data?.code;
    if (SESSION_CODES.has(code)) endSession(code);
    else if (code === RETRY_CODE) setTimeout(() => socket === current && !current.active && current.connect(), 3000);
    // Otherwise Socket.IO keeps retrying with backoff.
  });

  on("disconnect", (reason) => {
    // The server ended this connection (e.g. a restart): reconnect.
    if (reason === "io server disconnect" && useAuthStore.getState().status === "authenticated") {
      setTimeout(() => socket === current && current.connect(), 1000);
    }
  });

  on("session:expired", () => endSession("SESSION_EXPIRED"));

  on("notification:new", (payload) => {
    store().received(payload);
    toast.info(describeNotification(payload.notification).title);
  });
  on("notification:update", (payload) => store().updated(payload));
  on("notification:delete", (payload) => store().removed(payload));
  on("notification:read-all", (payload) => store().readEverything(payload));
};

export const disconnectNotifications = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
  store().reset();
};

// Keeps the connection in step with the session: open while signed in.
export const syncNotificationsWithAuth = () => {
  const apply = (status) => {
    if (status === "authenticated") connectNotifications();
    else if (status === "anonymous") disconnectNotifications();
  };

  apply(useAuthStore.getState().status);
  return useAuthStore.subscribe((state, previous) => {
    if (state.status !== previous.status || state.user?.id !== previous.user?.id) {
      if (state.user?.id !== previous.user?.id) disconnectNotifications();
      apply(state.status);
    }
  });
};
