// Shared, dependency-free definitions of canvas elements.
// Imported by the backend (validation, persistence) and the frontend (rendering, tools)
// so both sides agree on one object structure.

export const ELEMENT_TYPES = Object.freeze([
  "freehand",
  "rectangle",
  "circle",
  "ellipse",
  "diamond",
  "line",
  "arrow",
  "text",
  "sticky",
]);

// Types that behave as boxes (x, y, width, height) and can hold a text label.
export const BOX_TYPES = Object.freeze([
  "rectangle",
  "circle",
  "ellipse",
  "diamond",
  "text",
  "sticky",
]);

// Types drawn from a list of points relative to (x, y).
export const POINT_TYPES = Object.freeze(["freehand", "line", "arrow"]);

// Types that can attach to other elements through sourceId / targetId.
export const CONNECTOR_TYPES = Object.freeze(["line", "arrow"]);

export const DASH_STYLES = Object.freeze(["solid", "dashed", "dotted"]);
export const FONT_WEIGHTS = Object.freeze(["normal", "bold"]);
export const TEXT_ALIGNS = Object.freeze(["left", "center", "right"]);

// Every attribute a client may set on an element. Anything else is rejected.
// Server-managed fields (version, createdBy, updatedBy) are not listed here.
export const ELEMENT_ATTRIBUTES = Object.freeze([
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "points",
  "fill",
  "stroke",
  "strokeWidth",
  "opacity",
  "dash",
  "zIndex",
  "groupId",
  "text",
  "fontSize",
  "fontColor",
  "fontWeight",
  "align",
  "sourceId",
  "targetId",
  "arrowStart",
  "arrowEnd",
  "locked",
]);

export const LIMITS = Object.freeze({
  maxElementsPerBoard: 5000,
  maxOpsPerRequest: 200,
  maxBatchCreate: 500,
  maxPoints: 20000, // numbers, i.e. 10,000 coordinate pairs
  maxTextLength: 5000,
  maxCoordinate: 1_000_000,
  maxSize: 100_000,
  maxStrokeWidth: 100,
  minFontSize: 6,
  maxFontSize: 400,
  maxIdLength: 64,
});

export const DEFAULT_STYLE = Object.freeze({
  fill: "transparent",
  stroke: "#1f2937",
  strokeWidth: 2,
  opacity: 1,
  dash: "solid",
  fontSize: 18,
  fontColor: "#1f2937",
  fontWeight: "normal",
  align: "center",
});

export const STICKY_COLORS = Object.freeze([
  "#fef08a",
  "#fbcfe8",
  "#bfdbfe",
  "#bbf7d0",
  "#fed7aa",
]);

export const isBoxType = (type) => BOX_TYPES.includes(type);
export const isPointType = (type) => POINT_TYPES.includes(type);
export const isConnectorType = (type) => CONNECTOR_TYPES.includes(type);
