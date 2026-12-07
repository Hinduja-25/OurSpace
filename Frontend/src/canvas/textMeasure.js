import Konva from "konva";
import { FONT_FAMILY, LINE_HEIGHT } from "./textStyle.js";

export { FONT_FAMILY, LINE_HEIGHT, TEXT_PADDING, textPadding } from "./textStyle.js";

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
