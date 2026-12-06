import { unionBounds } from "@shared/geometry.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { elementBounds } from "./elementUtils.js";
import { fitBounds, zoomAt } from "./viewport.js";

const ui = () => useUiStore.getState();

const center = () => {
  const { stageSize } = ui();
  return { x: stageSize.width / 2, y: stageSize.height / 2 };
};

export const zoomBy = (factor) => {
  const { viewport, setViewport } = ui();
  setViewport(zoomAt(viewport, center(), viewport.scale * factor));
};

export const zoomIn = () => zoomBy(1.2);
export const zoomOut = () => zoomBy(1 / 1.2);

export const resetZoom = () => {
  const { viewport, setViewport } = ui();
  setViewport(zoomAt(viewport, center(), 1));
};

export const contentBounds = () => {
  const { elements } = useBoardStore.getState();
  const list = Object.values(elements);
  return unionBounds(list.map((el) => elementBounds(el, elements)));
};

// Fits all content on screen; with an empty board, shows the origin.
export const fitToContent = ({ maxScale = 1.5 } = {}) => {
  const { stageSize, setViewport } = ui();
  const bounds = contentBounds();

  if (!bounds) {
    setViewport({ x: stageSize.width / 2, y: stageSize.height / 2, scale: 1 });
    return;
  }

  setViewport(fitBounds(bounds, stageSize, { maxScale }));
};
