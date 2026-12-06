export const MIN_SCALE = 0.1;
export const MAX_SCALE = 4;

export const clampScale = (scale) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

// Screen (stage container) coordinates to world coordinates.
export const screenToWorld = (point, viewport) => ({
  x: (point.x - viewport.x) / viewport.scale,
  y: (point.y - viewport.y) / viewport.scale,
});

// New viewport after zooming to `scale` while keeping `point` (screen) fixed.
export const zoomAt = (viewport, point, scale) => {
  const next = clampScale(scale);
  const world = screenToWorld(point, viewport);
  return {
    scale: next,
    x: point.x - world.x * next,
    y: point.y - world.y * next,
  };
};

// Viewport that shows `bounds` centred within a stage of `size`.
export const fitBounds = (bounds, size, { padding = 80, maxScale = 1.5 } = {}) => {
  if (!bounds || size.width === 0 || size.height === 0) {
    return { x: size.width / 2, y: size.height / 2, scale: 1 };
  }

  const scale = clampScale(
    Math.min(
      (size.width - padding * 2) / Math.max(bounds.width, 1),
      (size.height - padding * 2) / Math.max(bounds.height, 1),
      maxScale
    )
  );

  return {
    scale,
    x: size.width / 2 - (bounds.x + bounds.width / 2) * scale,
    y: size.height / 2 - (bounds.y + bounds.height / 2) * scale,
  };
};

// World coordinates of the centre of the visible area.
export const visibleCenter = (viewport, size) => screenToWorld({ x: size.width / 2, y: size.height / 2 }, viewport);
