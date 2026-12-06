// Dependency-free geometry shared by the frontend (rendering, hit-testing,
// fit-to-screen) and the backend (layout of templates and AI diagrams).
// Rotation is ignored for bounds and connector anchors.

import { isBoxType, isPointType } from "./elements.js";

// Axis-aligned bounds { x, y, width, height } of an element.
export const getBounds = (element) => {
  if (isPointType(element.type) && Array.isArray(element.points) && element.points.length >= 2) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (let i = 0; i < element.points.length; i += 2) {
      minX = Math.min(minX, element.points[i]);
      maxX = Math.max(maxX, element.points[i]);
      minY = Math.min(minY, element.points[i + 1]);
      maxY = Math.max(maxY, element.points[i + 1]);
    }

    return {
      x: element.x + minX,
      y: element.y + minY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  return {
    x: element.x ?? 0,
    y: element.y ?? 0,
    width: element.width ?? 0,
    height: element.height ?? 0,
  };
};

export const getCenter = (bounds) => ({
  x: bounds.x + bounds.width / 2,
  y: bounds.y + bounds.height / 2,
});

// Smallest box containing every given bounds, or null for an empty list.
export const unionBounds = (list) => {
  if (list.length === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const b of list) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }

  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

export const boundsIntersect = (a, b) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

export const pointInBounds = (point, b, padding = 0) =>
  point.x >= b.x - padding &&
  point.x <= b.x + b.width + padding &&
  point.y >= b.y - padding &&
  point.y <= b.y + b.height + padding;

// Point where the ray from the element's centre towards `toward` leaves its outline.
export const anchorPoint = (element, toward) => {
  const bounds = getBounds(element);
  const c = getCenter(bounds);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;

  if (dx === 0 && dy === 0) return c;

  const hw = Math.max(bounds.width / 2, 1);
  const hh = Math.max(bounds.height / 2, 1);
  let t;

  if (element.type === "ellipse" || element.type === "circle") {
    t = 1 / Math.sqrt((dx * dx) / (hw * hw) + (dy * dy) / (hh * hh));
  } else if (element.type === "diamond") {
    t = 1 / (Math.abs(dx) / hw + Math.abs(dy) / hh);
  } else {
    t = Math.min(hw / Math.abs(dx || Number.EPSILON), hh / Math.abs(dy || Number.EPSILON));
  }

  return { x: c.x + dx * t, y: c.y + dy * t };
};

// Absolute [x1, y1, x2, y2] of a line or arrow. Ends attached to an element
// (sourceId / targetId) follow that element; free ends use the stored points.
export const connectorPoints = (connector, elementsById) => {
  const pts = connector.points ?? [0, 0, 0, 0];
  const n = pts.length;
  const freeStart = { x: connector.x + pts[0], y: connector.y + pts[1] };
  const freeEnd = { x: connector.x + pts[n - 2], y: connector.y + pts[n - 1] };

  const source = connector.sourceId ? elementsById[connector.sourceId] : null;
  const target = connector.targetId ? elementsById[connector.targetId] : null;
  const sourceOk = source && isBoxType(source.type);
  const targetOk = target && isBoxType(target.type);

  const startRef = sourceOk ? getCenter(getBounds(source)) : freeStart;
  const endRef = targetOk ? getCenter(getBounds(target)) : freeEnd;

  const start = sourceOk ? anchorPoint(source, endRef) : freeStart;
  const end = targetOk ? anchorPoint(target, startRef) : freeEnd;

  return [start.x, start.y, end.x, end.y];
};

export const isAttachedConnector = (element) => Boolean(element.sourceId || element.targetId);
