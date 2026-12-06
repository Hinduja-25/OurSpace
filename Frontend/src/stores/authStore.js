import { create } from "zustand";
import { authApi } from "../api/endpoints.js";

// status: "idle" (not checked yet) | "loading" | "authenticated" | "anonymous"
export const useAuthStore = create((set, get) => ({
  user: null,
  status: "idle",

  // Restores the session from the httpOnly cookie, once per page load.
  init: async () => {
    if (get().status !== "idle") return;
    set({ status: "loading" });

    try {
      const { user } = await authApi.me();
      set({ user, status: "authenticated" });
    } catch {
      set({ user: null, status: "anonymous" });
    }
  },

  login: async (credentials) => {
    const { user } = await authApi.login(credentials);
    set({ user, status: "authenticated" });
    return user;
  },

  register: async (details) => {
    const { user } = await authApi.register(details);
    set({ user, status: "authenticated" });
    return user;
  },

  logout: async () => {
    try {
      await authApi.logout();
    } finally {
      set({ user: null, status: "anonymous" });
    }
  },

  // The server rejected the session (expired or invalid).
  clearSession: () => set({ user: null, status: "anonymous" }),
}));
