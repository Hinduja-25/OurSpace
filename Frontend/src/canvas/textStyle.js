// Text settings shared by the canvas, the text editor and SVG export.
// Kept free of Konva so it can be used anywhere (including tests).

export const FONT_FAMILY = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const LINE_HEIGHT = 1.25;

// Inner padding of text inside each element type (in world units).
export const TEXT_PADDING = {
  text: 0,
  sticky: 14,
  default: 8,
};

export const textPadding = (type) => TEXT_PADDING[type] ?? TEXT_PADDING.default;
