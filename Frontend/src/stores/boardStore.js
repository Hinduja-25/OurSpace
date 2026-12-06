import { create } from "zustand";
import { sortOrder } from "../canvas/elementUtils.js";

// Board content. Elements are kept in a map keyed by ID so each canvas node
// can subscribe to its own element and re-render only when it changes.
// `order` (IDs by zIndex) changes only when elements are added, removed or
// re-layered.

const initialState = {
  board: null,
  role: null,
  elements: {},
  order: [],
  selectedIds: [],
  saveState: "saved", // "saved" | "saving" | "retrying" | "offline"
};

const affectsOrder = (patch) => "zIndex" in patch;

export const useBoardStore = create((set) => ({
  ...initialState,

  load: ({ board, role, elements }) => {
    const map = {};
    for (const el of elements) map[el.id] = el;
    // The save state belongs to the sync engine, which outlives reloads.
    set((state) => ({ ...initialState, saveState: state.saveState, board, role, elements: map, order: sortOrder(map) }));
  },

  reset: () => set(initialState),

  setBoard: (patch) => set((state) => ({ board: { ...state.board, ...patch } })),
  setRole: (role) => set({ role }),
  setSaveState: (saveState) => set({ saveState }),

  // Inserts or replaces whole elements.
  putElements: (list) =>
    set((state) => {
      if (list.length === 0) return state;
      const elements = { ...state.elements };
      let reorder = false;

      for (const el of list) {
        const previous = elements[el.id];
        if (!previous || previous.zIndex !== el.zIndex) reorder = true;
        elements[el.id] = el;
      }

      return { elements, order: reorder ? sortOrder(elements) : state.order };
    }),

  // Merges attribute patches: [{ id, patch }].
  patchElements: (updates) =>
    set((state) => {
      const elements = { ...state.elements };
      let reorder = false;
      let changed = false;

      for (const { id, patch } of updates) {
        if (!elements[id]) continue;
        elements[id] = { ...elements[id], ...patch };
        reorder ||= affectsOrder(patch);
        changed = true;
      }

      if (!changed) return state;
      return { elements, order: reorder ? sortOrder(elements) : state.order };
    }),

  removeElements: (ids) =>
    set((state) => {
      const removed = new Set(ids.filter((id) => state.elements[id]));
      if (removed.size === 0) return state;

      const elements = { ...state.elements };
      for (const id of removed) delete elements[id];

      return {
        elements,
        order: state.order.filter((id) => !removed.has(id)),
        selectedIds: state.selectedIds.filter((id) => !removed.has(id)),
      };
    }),

  // Records server-confirmed metadata without touching local attributes.
  // Never moves back to an older version (a collaborator's newer change may
  // already be shown).
  confirmElement: (id, { version, createdBy, updatedBy }) =>
    set((state) => {
      const current = state.elements[id];
      if (!current || (current.version ?? 0) > version) return state;
      return {
        elements: { ...state.elements, [id]: { ...current, version, createdBy, updatedBy } },
      };
    }),

  setSelection: (ids) => set({ selectedIds: [...new Set(ids)] }),
  clearSelection: () => set((state) => (state.selectedIds.length ? { selectedIds: [] } : state)),
}));
