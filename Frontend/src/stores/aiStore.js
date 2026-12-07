import { create } from "zustand";

// AI assistant panel state. The conversation is kept per board visit only.
//
// messages: [{ id, role: "user" | "assistant", task, text, status, note?, counts? }]
//   status (assistant): "preview" (waiting for Apply/Discard), "applied",
//   "discarded", "done" (text answer), "error", "stopped".
// preview: the proposal drawn on the canvas, or null:
//   { messageId, kind: "insert" | "changes", creates, updates: [{ id, patch }], deletes, bounds }

const initialState = {
  open: false,
  task: "generate",
  messages: [],
  pending: false,
  preview: null,
  configured: null, // null until the server has been asked
};

export const useAiStore = create((set) => ({
  ...initialState,

  setOpen: (open) => set({ open }),
  toggle: () => set((state) => ({ open: !state.open })),
  setTask: (task) => set({ task }),
  setConfigured: (configured) => set({ configured }),
  setPending: (pending) => set({ pending }),
  setPreview: (preview) => set({ preview }),
  addMessage: (message) => set((state) => ({ messages: [...state.messages, message] })),
  updateMessage: (id, patch) =>
    set((state) => ({ messages: state.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
  clearConversation: () => set({ messages: [], preview: null }),

  // Keeps whether the server has AI configured; resets everything else.
  reset: () => set((state) => ({ ...initialState, configured: state.configured })),
}));
