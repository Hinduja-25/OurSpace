import { isConnectorType } from "@shared/elements.js";
import { getBounds, connectorPoints, isAttachedConnector } from "@shared/geometry.js";

// Viewport culling: on large boards only the elements near the visible area
// are mounted as canvas nodes, so panning, zooming and redraws stay fast.

// Boards with fewer elements than this are always drawn in full.
export const CULL_THRESHOLD = 300;

// Extra area drawn around the screen, as a share of its size, so short pans
// do not mount and unmount nodes on every frame.
const MARGIN = 0.5;

// Room for strokes, arrowheads, shadows and connector labels.
const PADDING = 24;

// Elements are replaced (never mutated) when they change, so bounds can be
// cached per element object.
const boundsCache = new WeakMap();

const padded = (b, pad) => ({ x: b.x - pad, y: b.y - pad, width: b.width + pad * 2, height: b.height + pad * 2 });

const ownBounds = (element) => {
  let bounds = boundsCache.get(element);
  if (bounds) return bounds;

  bounds = getBounds(element);
  if (element.rotation) {
    // Elements rotate around their own (x, y), so a rotated element stays
    // inside the circle around that point that reaches its farthest corner.
    const ox = element.x ?? 0;
    const oy = element.y ?? 0;
    const r = Math.max(
      ...[bounds.x, bounds.x + bounds.width].flatMap((cx) =>
        [bounds.y, bounds.y + bounds.height].map((cy) => Math.hypot(cx - ox, cy - oy))
      )
    );
    bounds = { x: ox - r, y: oy - r, width: r * 2, height: r * 2 };
  }
  bounds = padded(bounds, PADDING + (element.strokeWidth ?? 0));
  boundsCache.set(element, bounds);
  return bounds;
};

// Attached connectors follow other elements, so they are measured each time.
const connectorBounds = (element, elements) => {
  const [x1, y1, x2, y2] = connectorPoints(element, elements);
  return padded(
    { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) },
    PADDING * 2
  );
};

export const cullBounds = (element, elements) =>
  isConnectorType(element.type) && isAttachedConnector(element) ? connectorBounds(element, elements) : ownBounds(element);

// World-space rectangle of the screen, grown by MARGIN on each side.
export const viewRect = (viewport, size, margin = MARGIN) => {
  const width = size.width / viewport.scale;
  const height = size.height / viewport.scale;
  return {
    x: -viewport.x / viewport.scale - width * margin,
    y: -viewport.y / viewport.scale - height * margin,
    width: width * (1 + margin * 2),
    height: height * (1 + margin * 2),
  };
};

const overlaps = (a, b) =>
  a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;

/**
 * IDs (in drawing order) of the elements to mount. `keep` holds IDs that are
 * always mounted, such as the selection (the transformer needs their nodes)
 * and the element whose text is being edited.
 */
export const visibleIds = (order, elements, rect, keep = new Set()) => {
  const ids = [];
  for (const id of order) {
    const element = elements[id];
    if (!element) continue;
    if (keep.has(id) || overlaps(cullBounds(element, elements), rect)) ids.push(id);
  }
  return ids;
};

export const sameIds = (a, b) => a.length === b.length && a.every((id, i) => id === b[i]);
