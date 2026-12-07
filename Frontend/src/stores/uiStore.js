import { create } from "zustand";
import { DEFAULT_STYLE, STICKY_COLORS } from "@shared/elements.js";

// Workspace UI state: active tool, style for new elements, viewport and
// view toggles. Nothing here is persisted to the server.

const initialState = {
  tool: "select",
  style: { ...DEFAULT_STYLE, stickyFill: STICKY_COLORS[0] },
  viewport: { x: 0, y: 0, scale: 1 },
  stageSize: { width: 0, height: 0 },
  showGrid: true,
  snapToGrid: false,
  editingId: null,
  erasingIds: [],
  spacePanning: false,
  canUndo: false,
  canRedo: false,
  templatesOpen: false,
  // Screen position ({ x, y } in the canvas area) of the open context menu.
  contextMenu: null,
  // Mounts every element, including off-screen ones (used by PNG export).
  renderAll: false,
};

export const useUiStore = create((set) => ({
  ...initialState,

  setTool: (tool) => set({ tool, editingId: null, contextMenu: null }),
  setStyle: (patch) => set((state) => ({ style: { ...state.style, ...patch } })),
  setViewport: (viewport) => set({ viewport }),
  setStageSize: (stageSize) => set({ stageSize }),
  toggleGrid: () => set((state) => ({ showGrid: !state.showGrid })),
  toggleSnap: () => set((state) => ({ snapToGrid: !state.snapToGrid })),
  setEditingId: (editingId) => set({ editingId }),
  setErasingIds: (erasingIds) => set({ erasingIds }),
  setSpacePanning: (spacePanning) => set({ spacePanning }),
  setHistoryState: (canUndo, canRedo) => set({ canUndo, canRedo }),
  setTemplatesOpen: (templatesOpen) => set({ templatesOpen }),
  openContextMenu: (contextMenu) => set({ contextMenu }),
  closeContextMenu: () => set((state) => (state.contextMenu ? { contextMenu: null } : state)),
  setRenderAll: (renderAll) => set({ renderAll }),

  // Keeps the user's style preferences, resets everything else.
  reset: () =>
    set((state) => ({
      ...initialState,
      style: state.style,
      showGrid: state.showGrid,
      snapToGrid: state.snapToGrid,
    })),
}));
