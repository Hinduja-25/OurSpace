import { create } from "zustand";
import { ACTION_KINDS } from "@shared/notifications.js";
import { accessRequestsApi, invitationsApi, notificationsApi } from "../api/endpoints.js";
import { errorCode } from "../api/client.js";
import {
  allRead,
  appendPage,
  changesMyBoards,
  mergeNotification,
  withActionStatus,
  withoutNotification,
  withRead,
} from "../lib/notifications.js";

const PAGE_SIZE = 20;

const initialState = {
  items: [],
  unreadCount: 0,
  nextCursor: null,
  // "idle" | "loading" | "ready" | "error"
  status: "idle",
  loadingMore: false,
  // Notification IDs with an Accept/Decline/Approve/Reject in flight.
  responding: {},
  // The latest notification that arrived or changed, so pages can react
  // (e.g. the share dialog reloads its lists).
  lastEvent: null,
  // Bumped when the user's boards change; the dashboard reloads on it.
  boardsVersion: 0,
};

// Only the newest load may write its result.
let loadToken = 0;

const RESULT_STATUS = {
  accept: "accepted",
  decline: "declined",
  approve: "approved",
  reject: "rejected",
};

const ANSWERS = {
  [ACTION_KINDS.INVITATION]: {
    accept: (n) => invitationsApi.accept(n.action.id),
    decline: (n) => invitationsApi.decline(n.action.id),
  },
  [ACTION_KINDS.ACCESS_REQUEST]: {
    approve: (n, role) => accessRequestsApi.approve(n.action.id, role),
    reject: (n) => accessRequestsApi.reject(n.action.id),
  },
};

export const useNotificationStore = create((set, get) => {
  const unreadDelta = (id, read) => {
    const item = get().items.find((n) => n.id === id);
    if (!item || item.read === read) return 0;
    return read ? -1 : 1;
  };

  return {
    ...initialState,

    reset: () => {
      loadToken += 1;
      set(initialState);
    },

    // Loads the newest page. Called on connect and every reconnect, so
    // anything that happened while offline shows up.
    load: async () => {
      const token = ++loadToken;
      if (get().status !== "ready") set({ status: "loading" });

      try {
        const page = await notificationsApi.list({ limit: PAGE_SIZE });
        if (token !== loadToken) return;
        set({
          items: page.notifications,
          nextCursor: page.nextCursor,
          unreadCount: page.unreadCount,
          status: "ready",
        });
      } catch {
        if (token === loadToken) set((s) => ({ status: s.items.length ? "ready" : "error" }));
      }
    },

    loadMore: async () => {
      const { nextCursor, loadingMore } = get();
      if (!nextCursor || loadingMore) return;
      const token = loadToken;
      set({ loadingMore: true });

      try {
        const page = await notificationsApi.list({ limit: PAGE_SIZE, cursor: nextCursor });
        if (token !== loadToken) return;
        set((s) => ({
          items: appendPage(s.items, page.notifications),
          nextCursor: page.nextCursor,
          unreadCount: page.unreadCount,
        }));
      } finally {
        if (token === loadToken) set({ loadingMore: false });
      }
    },

    // --- Live events from the server ---------------------------------------

    received: ({ notification, unreadCount }) =>
      set((s) => ({
        items: mergeNotification(s.items, notification),
        unreadCount,
        lastEvent: { kind: "new", notification },
        boardsVersion: changesMyBoards(notification) ? s.boardsVersion + 1 : s.boardsVersion,
      })),

    updated: ({ notification, unreadCount }) =>
      set((s) => ({
        items: mergeNotification(s.items, notification),
        unreadCount,
        lastEvent: { kind: "update", notification },
      })),

    removed: ({ id, unreadCount }) => set((s) => ({ items: withoutNotification(s.items, id), unreadCount })),

    readEverything: ({ unreadCount }) => set((s) => ({ items: allRead(s.items), unreadCount })),

    // --- User actions (optimistic; the server's answer has the final count) -

    markRead: async (id, read = true) => {
      const delta = unreadDelta(id, read);
      if (delta === 0) return;
      set((s) => ({ items: withRead(s.items, id, read), unreadCount: Math.max(0, s.unreadCount + delta) }));

      try {
        const { unreadCount } = await notificationsApi.setRead(id, read);
        set({ unreadCount });
      } catch {
        get().load();
      }
    },

    markAllRead: async () => {
      if (get().unreadCount === 0) return;
      set((s) => ({ items: allRead(s.items), unreadCount: 0 }));
      try {
        await notificationsApi.readAll();
      } catch {
        get().load();
      }
    },

    remove: async (id) => {
      const delta = unreadDelta(id, true);
      set((s) => ({ items: withoutNotification(s.items, id), unreadCount: Math.max(0, s.unreadCount + delta) }));
      try {
        const { unreadCount } = await notificationsApi.remove(id);
        set({ unreadCount });
      } catch {
        get().load();
      }
    },

    /**
     * Answers an invitation (accept | decline) or an access request
     * (approve | reject, optionally with a role). Resolves with the server's
     * response; rejects with the API error, after showing the real status if
     * someone else already decided.
     */
    respond: async (notification, answer, role) => {
      const send = ANSWERS[notification.action?.kind]?.[answer];
      if (!send) throw new Error(`Cannot ${answer} this notification`);

      const { id } = notification;
      set((s) => ({ responding: { ...s.responding, [id]: answer } }));
      const wasUnread = !notification.read;

      try {
        const result = await send(notification, role);
        set((s) => ({
          items: withActionStatus(s.items, id, RESULT_STATUS[answer]),
          unreadCount: Math.max(0, s.unreadCount - (wasUnread ? 1 : 0)),
          boardsVersion: answer === "accept" ? s.boardsVersion + 1 : s.boardsVersion,
          lastEvent: { kind: "answered", notification, answer },
        }));
        return result;
      } catch (error) {
        const code = errorCode(error);
        const status = error?.response?.data?.details?.status;
        if ((code === "INVITATION_CLOSED" || code === "ACCESS_REQUEST_CLOSED") && status) {
          set((s) => ({ items: withActionStatus(s.items, id, status) }));
        } else if (error?.response?.status === 404) {
          set((s) => ({ items: withActionStatus(s.items, id, "cancelled") }));
        }
        throw error;
      } finally {
        set((s) => {
          const { [id]: _done, ...rest } = s.responding;
          return { responding: rest };
        });
      }
    },
  };
});
