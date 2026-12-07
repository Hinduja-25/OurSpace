import { isBoxType, isConnectorType } from "../../shared/elements.js";
import { getBounds, getCenter, boundsIntersect, connectorPoints, unionBounds } from "../../shared/geometry.js";

// What the AI sees of the board: the selected elements, or those on screen,
// reduced to the facts it needs (no styling noise, no point lists).

export const MAX_CONTEXT_ELEMENTS = 150;

const round = (value) => Math.round(value);

const boundsOf = (element, byId) => {
  if (isConnectorType(element.type) && (element.sourceId || element.targetId)) {
    const [x1, y1, x2, y2] = connectorPoints(element, byId);
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
  }
  return getBounds(element);
};

/**
 * Picks the elements an AI request is about.
 * - With a selection: the selected elements plus connectors between them.
 * - Otherwise: the elements in the visible area (viewport, world units).
 * - Otherwise: the whole board.
 * Capped at MAX_CONTEXT_ELEMENTS, keeping those nearest the centre.
 */
export const selectContext = (elements, { selectedIds = [], viewport } = {}) => {
  const byId = Object.fromEntries(elements.map((el) => [el.id, el]));
  let picked;
  let scope;

  const selected = [...new Set(selectedIds)].map((id) => byId[id]).filter(Boolean);
  if (selected.length > 0) {
    const ids = new Set(selected.map((el) => el.id));
    const between = elements.filter(
      (el) => isConnectorType(el.type) && !ids.has(el.id) && ids.has(el.sourceId) && ids.has(el.targetId)
    );
    picked = [...selected, ...between];
    scope = "selection";
  } else if (viewport) {
    picked = elements.filter((el) => boundsIntersect(boundsOf(el, byId), viewport));
    scope = "visible area";
  } else {
    picked = elements;
    scope = "whole board";
  }

  const total = picked.length;
  if (picked.length > MAX_CONTEXT_ELEMENTS) {
    const area = viewport ?? unionBounds(picked.map((el) => boundsOf(el, byId)));
    const center = getCenter(area);
    const distance = (el) => {
      const c = getCenter(boundsOf(el, byId));
      return Math.hypot(c.x - center.x, c.y - center.y);
    };
    picked = [...picked].sort((a, b) => distance(a) - distance(b)).slice(0, MAX_CONTEXT_ELEMENTS);
  }

  return { elements: picked, scope, total, truncated: total > picked.length };
};

// One element as the AI sees it.
export const compactElement = (element) => {
  const label = element.text ? String(element.text).slice(0, 300) : undefined;

  if (isConnectorType(element.type) && (element.sourceId || element.targetId)) {
    return { id: element.id, type: "connector", from: element.sourceId ?? null, to: element.targetId ?? null, label };
  }

  const b = getBounds(element);
  const compact = {
    id: element.id,
    type: element.type === "freehand" ? "drawing" : element.type,
    label,
    x: round(b.x),
    y: round(b.y),
    w: round(b.width),
    h: round(b.height),
  };
  if (isBoxType(element.type) && element.fill && element.fill !== "transparent") compact.fill = element.fill;
  if (element.groupId) compact.group = element.groupId;
  return compact;
};

export const describeContext = ({ elements, scope, total, truncated }) => {
  const header = truncated
    ? `Board context (${scope}): the ${elements.length} elements nearest the centre, of ${total}.`
    : `Board context (${scope}): ${elements.length} elements.`;
  return `${header}\n${JSON.stringify(elements.map(compactElement))}`;
};
