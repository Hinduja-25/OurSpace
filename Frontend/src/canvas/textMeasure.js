import Konva from "konva";

export const FONT_FAMILY = "Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const LINE_HEIGHT = 1.25;

// Inner padding of text inside each element type (in world units).
export const TEXT_PADDING = {
  text: 0,
  sticky: 14,
  default: 8,
};

export const textPadding = (type) => TEXT_PADDING[type] ?? TEXT_PADDING.default;

let measurer = null;

// Height of wrapped text at a given width, matching how Konva renders it.
export const measureTextHeight = ({ text, fontSize, fontWeight, width }) => {
  measurer ??= new Konva.Text({ fontFamily: FONT_FAMILY, lineHeight: LINE_HEIGHT, wrap: "word" });
  measurer.setAttrs({
    text: text || " ",
    fontSize,
    fontStyle: fontWeight === "bold" ? "bold" : "normal",
    width: Math.max(width, 1),
  });
  return Math.ceil(measurer.height());
};
