import { unionBounds } from "@shared/geometry.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { createElements } from "./commands.js";
import { elementBounds, maxZ } from "./elementUtils.js";
import { fitBounds, visibleCenter } from "./viewport.js";

const round = (value) => Math.round(value * 100) / 100;

/**
 * Adds a set of new elements (template, import) where the user is looking:
 * centred on the visible area, above everything else, selected, and as one
 * undoable change. Zooms out if they do not fit on screen.
 * Returns the inserted elements, or null if nothing was inserted.
 */
export const insertElements = (list) => {
  if (list.length === 0) return null;

  const { elements } = useBoardStore.getState();
  const { viewport, stageSize, setViewport, setTool } = useUiStore.getState();

  const byId = Object.fromEntries(list.map((el) => [el.id, el]));
  const bounds = unionBounds(list.map((el) => elementBounds(el, byId)));
  const target = visibleCenter(viewport, stageSize);
  const dx = target.x - (bounds.x + bounds.width / 2);
  const dy = target.y - (bounds.y + bounds.height / 2);
  const zBase = maxZ(elements) + 1;

  const placed = [...list]
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((el, i) => ({ ...el, x: round((el.x ?? 0) + dx), y: round((el.y ?? 0) + dy), zIndex: zBase + i }));

  if (!createElements(placed)) return null;

  setTool("select");
  useBoardStore.getState().setSelection(placed.map((el) => el.id));

  const placedBounds = { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
  const visibleWidth = stageSize.width / viewport.scale;
  const visibleHeight = stageSize.height / viewport.scale;
  if (placedBounds.width > visibleWidth * 0.9 || placedBounds.height > visibleHeight * 0.9) {
    setViewport(fitBounds(placedBounds, stageSize, { maxScale: viewport.scale }));
  }

  return placed;
};
