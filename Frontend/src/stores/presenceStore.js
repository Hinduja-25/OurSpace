import { create } from "zustand";

// Who else is on the board, where their cursors are, and the state of the
// real-time connection. Nothing here is persisted.
//
// connection: "connecting" (first attempt) | "connected" | "reconnecting"

const initialState = {
  connection: "connecting",
  selfSocketId: null,
  collaborators: [], // [{ socketId, userId, name, role }]
  cursors: {}, // socketId -> { userId, name, x, y }
};

export const usePresenceStore = create((set) => ({
  ...initialState,

  reset: () => set(initialState),
  setConnection: (connection) => set({ connection }),
  setSelfSocketId: (selfSocketId) => set({ selfSocketId }),
  setCollaborators: (collaborators) =>
    set((state) => {
      // Drop cursors of people who are no longer here.
      const present = new Set(collaborators.map((c) => c.socketId));
      const cursors = Object.fromEntries(Object.entries(state.cursors).filter(([socketId]) => present.has(socketId)));
      return { collaborators, cursors };
    }),

  moveCursor: ({ socketId, userId, name, x, y, hidden }) =>
    set((state) => {
      if (hidden) {
        if (!state.cursors[socketId]) return state;
        const { [socketId]: _removed, ...rest } = state.cursors;
        return { cursors: rest };
      }
      return { cursors: { ...state.cursors, [socketId]: { userId, name, x, y } } };
    }),

  removeCursor: (socketId) =>
    set((state) => {
      if (!state.cursors[socketId]) return state;
      const { [socketId]: _removed, ...rest } = state.cursors;
      return { cursors: rest };
    }),

  clearCursors: () => set({ cursors: {} }),
}));

// Other people on the board, one entry per user (they may have several tabs open).
export const uniqueCollaborators = (collaborators, selfUserId) => {
  const seen = new Map();
  for (const c of collaborators) {
    if (c.userId !== selfUserId && !seen.has(c.userId)) seen.set(c.userId, c);
  }
  return [...seen.values()];
};
