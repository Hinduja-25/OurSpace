import { ELEMENT_ATTRIBUTES, STICKY_COLORS, isBoxType, isConnectorType } from "@shared/elements.js";
import { getBounds, connectorPoints } from "@shared/geometry.js";

export const GRID_SIZE = 24;

// The element as sent to the server: identity plus client-settable attributes.
// Server-managed fields (version, createdBy, updatedBy) are stripped.
export const toWire = (element) => {
  const wire = { id: element.id, type: element.type };
  for (const key of ELEMENT_ATTRIBUTES) {
    if (element[key] !== undefined) wire[key] = element[key];
  }
  return wire;
};

// Value an attribute effectively has when it was never set. Used when undo
// must restore "unset", since patches cannot remove attributes.
const UNSET_VALUES = {
  rotation: 0,
  opacity: 1,
  zIndex: 0,
  groupId: null,
  sourceId: null,
  targetId: null,
  text: "",
  arrowStart: false,
  arrowEnd: false,
  locked: false,
  dash: "solid",
};

export const pick = (element, keys) => {
  const result = {};
  for (const key of keys) {
    result[key] = element[key] === undefined ? (UNSET_VALUES[key] ?? null) : element[key];
  }
  return result;
};

export const valuesEqual = (a, b) => {
  if (a === b) return true;
  if (a == null && b == null) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, i) => value === b[i]);
  }
  return false;
};

export const snap = (value, enabled, size = GRID_SIZE) => (enabled ? Math.round(value / size) * size : value);

export const dashArray = (dash, strokeWidth = 2) => {
  const w = Math.max(strokeWidth, 1);
  if (dash === "dashed") return [w * 4, w * 3];
  if (dash === "dotted") return [w * 0.1, w * 2.5];
  return undefined;
};

export const maxZ = (elements) => {
  let max = 0;
  for (const el of Object.values(elements)) max = Math.max(max, el.zIndex ?? 0);
  return max;
};

export const sortOrder = (elements) =>
  Object.values(elements)
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0) || (a.id < b.id ? -1 : 1))
    .map((el) => el.id);

// Bounds that also work for connectors attached to other elements.
export const elementBounds = (element, elementsById) => {
  if (isConnectorType(element.type) && (element.sourceId || element.targetId)) {
    const [x1, y1, x2, y2] = connectorPoints(element, elementsById);
    return {
      x: Math.min(x1, x2),
      y: Math.min(y1, y2),
      width: Math.abs(x2 - x1),
      height: Math.abs(y2 - y1),
    };
  }
  return getBounds(element);
};

// Builds a new element of a tool's type from the active style.
export const buildElement = ({ id, type, x, y, width, height, points, style, zIndex, extra = {} }) => {
  const base = { id, type, x, y, zIndex, opacity: style.opacity };

  switch (type) {
    case "text":
      return {
        ...base,
        width,
        height,
        text: "",
        fontSize: style.fontSize,
        fontColor: style.fontColor,
        fontWeight: style.fontWeight,
        align: "left",
        ...extra,
      };
    case "sticky":
      return {
        ...base,
        width,
        height,
        text: "",
        fill: STICKY_COLORS.includes(style.stickyFill) ? style.stickyFill : STICKY_COLORS[0],
        fontSize: 16,
        fontColor: "#1f2937",
        fontWeight: "normal",
        align: "left",
        ...extra,
      };
    case "freehand":
      return { ...base, points, stroke: style.stroke, strokeWidth: style.strokeWidth, ...extra };
    case "line":
    case "arrow":
      return {
        ...base,
        points,
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        dash: style.dash,
        arrowStart: false,
        arrowEnd: type === "arrow",
        ...extra,
      };
    default:
      return {
        ...base,
        width,
        height,
        fill: style.fill,
        stroke: style.stroke,
        strokeWidth: style.strokeWidth,
        dash: style.dash,
        text: "",
        fontSize: style.fontSize,
        fontColor: style.fontColor,
        fontWeight: style.fontWeight,
        align: "center",
        ...extra,
      };
  }
};

// Copies elements with fresh IDs. Connectors keep pointing at copied elements;
// groups are copied as new groups.
export const cloneElements = (elements, { createId, offset = GRID_SIZE, zStart }) => {
  const idMap = new Map(elements.map((el) => [el.id, createId()]));
  const groupMap = new Map();
  const mapGroup = (groupId) => {
    if (!groupId) return groupId ?? null;
    if (!groupMap.has(groupId)) groupMap.set(groupId, createId());
    return groupMap.get(groupId);
  };

  return elements.map((el, index) => {
    const copy = toWire(el);
    copy.id = idMap.get(el.id);
    copy.x = (el.x ?? 0) + offset;
    copy.y = (el.y ?? 0) + offset;
    copy.zIndex = zStart + index;
    if (el.groupId !== undefined) copy.groupId = mapGroup(el.groupId);
    if (el.sourceId) copy.sourceId = idMap.get(el.sourceId) ?? el.sourceId;
    if (el.targetId) copy.targetId = idMap.get(el.targetId) ?? el.targetId;
    return copy;
  });
};

// Connectors whose ends both lie inside the given set of IDs.
export const connectorsBetween = (ids, elements) => {
  const set = new Set(ids);
  return Object.values(elements)
    .filter((el) => isConnectorType(el.type) && el.sourceId && el.targetId)
    .filter((el) => set.has(el.sourceId) && set.has(el.targetId) && !set.has(el.id))
    .map((el) => el.id);
};

// Connectors attached to any of the given element IDs.
export const connectorsAttachedTo = (ids, elements) => {
  const set = new Set(ids);
  return Object.values(elements)
    .filter((el) => isConnectorType(el.type) && (set.has(el.sourceId) || set.has(el.targetId)))
    .map((el) => el.id);
};

// Adds every member of a group whenever one member is in the list.
export const expandGroups = (ids, elements) => {
  const groups = new Set(ids.map((id) => elements[id]?.groupId).filter(Boolean));
  if (groups.size === 0) return ids;
  const result = new Set(ids);
  for (const el of Object.values(elements)) {
    if (el.groupId && groups.has(el.groupId)) result.add(el.id);
  }
  return [...result];
};

export const topmostBoxAt = (point, order, elements, padding = 4) => {
  for (let i = order.length - 1; i >= 0; i -= 1) {
    const el = elements[order[i]];
    if (!el || !isBoxType(el.type)) continue;
    const b = getBounds(el);
    if (
      point.x >= b.x - padding &&
      point.x <= b.x + b.width + padding &&
      point.y >= b.y - padding &&
      point.y <= b.y + b.height + padding
    ) {
      return el.id;
    }
  }
  return null;
};

// Keeps rotation within the range the server accepts.
export const normalizeRotation = (degrees) => {
  const r = ((degrees % 360) + 360) % 360;
  return Math.round((r > 180 ? r - 360 : r) * 100) / 100;
};
