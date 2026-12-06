import { create } from "zustand";

let nextId = 1;

export const useToastStore = create((set, get) => ({
  toasts: [],

  push: (message, tone = "info", ttl = 4000) => {
    // Avoid stacking the same message repeatedly.
    if (get().toasts.some((t) => t.message === message)) return;

    const id = nextId;
    nextId += 1;
    set((state) => ({ toasts: [...state.toasts.slice(-3), { id, message, tone }] }));

    if (ttl > 0) {
      setTimeout(() => get().dismiss(id), ttl);
    }
  },

  dismiss: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
}));

export const toast = {
  info: (message) => useToastStore.getState().push(message, "info"),
  success: (message) => useToastStore.getState().push(message, "success"),
  error: (message) => useToastStore.getState().push(message, "error", 6000),
};
