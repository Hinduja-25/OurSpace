import { unionBounds } from "@shared/geometry.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { createElements } from "./commands.js";
import { elementBounds, maxZ } from "./elementUtils.js";
import { fitBounds, visibleCenter } from "./viewport.js";

const round = (value) => Math.round(value * 100) / 100;

// The visible part of the board, in board coordinates.
export const visibleArea = () => {
  const { viewport, stageSize } = useUiStore.getState();
  return {
    x: -viewport.x / viewport.scale,
    y: -viewport.y / viewport.scale,
    width: stageSize.width / viewport.scale,
    height: stageSize.height / viewport.scale,
  };
};

/**
 * Moves a set of new elements so they are centred on the visible area and
 * stacked above everything on the board. Nothing is created.
 * Returns { placed, bounds }, or null for an empty list.
 */
export const placeElements = (list) => {
  if (list.length === 0) return null;

  const { elements } = useBoardStore.getState();
  const { viewport, stageSize } = useUiStore.getState();

  const byId = Object.fromEntries(list.map((el) => [el.id, el]));
  const bounds = unionBounds(list.map((el) => elementBounds(el, byId)));
  const target = visibleCenter(viewport, stageSize);
  const dx = target.x - (bounds.x + bounds.width / 2);
  const dy = target.y - (bounds.y + bounds.height / 2);
  const zBase = maxZ(elements) + 1;

  const placed = [...list]
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0))
    .map((el, i) => ({ ...el, x: round((el.x ?? 0) + dx), y: round((el.y ?? 0) + dy), zIndex: zBase + i }));

  return { placed, bounds: { ...bounds, x: bounds.x + dx, y: bounds.y + dy } };
};

// Zooms out or pans so `bounds` is on screen; leaves the view alone if it already is.
export const revealBounds = (bounds) => {
  if (!bounds) return;
  const { viewport, stageSize, setViewport } = useUiStore.getState();
  const view = visibleArea();
  const margin = 0.05;

  const fits = bounds.width <= view.width * 0.9 && bounds.height <= view.height * 0.9;
  const inside =
    bounds.x >= view.x + view.width * margin &&
    bounds.y >= view.y + view.height * margin &&
    bounds.x + bounds.width <= view.x + view.width * (1 - margin) &&
    bounds.y + bounds.height <= view.y + view.height * (1 - margin);

  if (!fits || !inside) setViewport(fitBounds(bounds, stageSize, { maxScale: viewport.scale }));
};

/**
 * Adds a set of new elements (template, import, AI) where the user is looking:
 * centred on the visible area, above everything else, selected, and as one
 * undoable change. Zooms out if they do not fit on screen.
 * Pass `{ placed: true }` for elements that placeElements already positioned.
 * Returns the inserted elements, or null if nothing was inserted.
 */
export const insertElements = (list, { placed: alreadyPlaced = false } = {}) => {
  if (list.length === 0) return null;

  let placed = list;
  let bounds;
  if (alreadyPlaced) {
    const byId = Object.fromEntries(list.map((el) => [el.id, el]));
    bounds = unionBounds(list.map((el) => elementBounds(el, byId)));
  } else {
    ({ placed, bounds } = placeElements(list));
  }

  if (!createElements(placed)) return null;

  useUiStore.getState().setTool("select");
  useBoardStore.getState().setSelection(placed.map((el) => el.id));
  revealBounds(bounds);

  return placed;
};
