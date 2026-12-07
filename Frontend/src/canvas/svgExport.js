import { isConnectorType } from "@shared/elements.js";
import { connectorPoints, unionBounds } from "@shared/geometry.js";
import { dashArray, elementBounds, sortOrder } from "./elementUtils.js";
import { FONT_FAMILY, LINE_HEIGHT, textPadding } from "./textStyle.js";

// Serializes board elements to a standalone SVG that matches the canvas:
// same shapes, wrapping, alignment and arrowheads. Used for SVG export and
// template previews. Text width comes from `measure(text, font)`, which is a
// canvas measurement in the browser and an estimate in tests.

const DEFAULT_TEXT_COLOR = "#1f2937";
const DEFAULT_STROKE = "#1f2937";

export const estimateTextWidth = (text, fontSize) => text.length * fontSize * 0.55;

let measureContext = null;
export const canvasMeasure = (text, fontSize, fontWeight) => {
  if (typeof document === "undefined") return estimateTextWidth(text, fontSize);
  measureContext ??= document.createElement("canvas").getContext("2d");
  measureContext.font = `${fontWeight === "bold" ? "bold " : ""}${fontSize}px ${FONT_FAMILY}`;
  return measureContext.measureText(text).width;
};

const escapeXml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);

const num = (value) => Math.round(value * 100) / 100;

// Word wrapping like Konva's wrap="word": explicit newlines first, then
// words, breaking words that are longer than a whole line.
export const wrapText = (text, maxWidth, measureWidth) => {
  const lines = [];

  for (const paragraph of String(text).split("\n")) {
    let line = "";

    for (const word of paragraph.split(" ")) {
      const candidate = line ? `${line} ${word}` : word;
      if (measureWidth(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }

      if (line) lines.push(line);
      line = "";

      if (measureWidth(word) <= maxWidth) {
        line = word;
        continue;
      }

      // A single word wider than the line: break it by characters.
      for (const char of word) {
        if (line && measureWidth(line + char) > maxWidth) {
          lines.push(line);
          line = "";
        }
        line += char;
      }
    }

    lines.push(line);
  }

  return lines;
};

// Text inside a box, positioned the way Konva positions it.
const boxText = (element, { measure, verticalAlign }) => {
  if (!element.text) return "";

  const fontSize = element.fontSize ?? 18;
  const fontWeight = element.fontWeight === "bold" ? "bold" : "normal";
  const padding = textPadding(element.type);
  const width = element.width ?? 0;
  const height = element.height ?? 0;
  const lineHeight = fontSize * LINE_HEIGHT;
  const measureWidth = (t) => measure(t, fontSize, fontWeight);

  let lines = wrapText(element.text, Math.max(width - padding * 2, 1), measureWidth);
  const maxLines = Math.max(1, Math.floor((height - padding * 2) / lineHeight));
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    lines[maxLines - 1] = `${lines[maxLines - 1].replace(/.$/, "")}…`;
  }

  const align = element.align ?? "center";
  const anchor = align === "left" ? "start" : align === "right" ? "end" : "middle";
  const x = align === "left" ? padding : align === "right" ? width - padding : width / 2;
  const offsetY = verticalAlign === "middle" ? (height - lines.length * lineHeight - padding * 2) / 2 : 0;

  const spans = lines
    .map((line, i) => `<tspan x="${num(x)}" y="${num(padding + offsetY + i * lineHeight + lineHeight / 2)}">${escapeXml(line)}</tspan>`)
    .join("");

  return `<text font-family="${escapeXml(FONT_FAMILY)}" font-size="${fontSize}" font-weight="${fontWeight}" fill="${escapeXml(
    element.fontColor ?? DEFAULT_TEXT_COLOR
  )}" text-anchor="${anchor}" dominant-baseline="central" xml:space="preserve">${spans}</text>`;
};

const strokeAttrs = (element, { linear = false } = {}) => {
  const width = element.strokeWidth ?? 2;
  const dash = dashArray(element.dash, width);
  return [
    `stroke="${escapeXml(element.stroke ?? DEFAULT_STROKE)}"`,
    `stroke-width="${width}"`,
    dash ? `stroke-dasharray="${dash.map(num).join(" ")}"` : "",
    linear || dash ? 'stroke-linecap="round" stroke-linejoin="round"' : "",
  ]
    .filter(Boolean)
    .join(" ");
};

const fillAttr = (fill) => (!fill || fill === "transparent" ? 'fill="none"' : `fill="${escapeXml(fill)}"`);

// Konva's tension curve for freehand strokes (cardinal spline with tension 0.4).
const controlPoints = (x0, y0, x1, y1, x2, y2, t) => {
  const d01 = Math.hypot(x1 - x0, y1 - y0);
  const d12 = Math.hypot(x2 - x1, y2 - y1);
  const sum = d01 + d12 || 1;
  const fa = (t * d01) / sum;
  const fb = (t * d12) / sum;
  return [x1 - fa * (x2 - x0), y1 - fa * (y2 - y0), x1 + fb * (x2 - x0), y1 + fb * (y2 - y0)];
};

export const freehandPath = (points, tension = 0.4) => {
  const n = points.length / 2;
  if (n < 2) return `M${num(points[0] ?? 0)} ${num(points[1] ?? 0)}`;
  if (n === 2) return `M${num(points[0])} ${num(points[1])}L${num(points[2])} ${num(points[3])}`;

  const cps = [];
  for (let i = 1; i < n - 1; i += 1) {
    cps.push(controlPoints(points[2 * i - 2], points[2 * i - 1], points[2 * i], points[2 * i + 1], points[2 * i + 2], points[2 * i + 3], tension));
  }

  let d = `M${num(points[0])} ${num(points[1])}Q${num(cps[0][0])} ${num(cps[0][1])} ${num(points[2])} ${num(points[3])}`;
  for (let i = 1; i < n - 2; i += 1) {
    d += `C${num(cps[i - 1][2])} ${num(cps[i - 1][3])} ${num(cps[i][0])} ${num(cps[i][1])} ${num(points[2 * i + 2])} ${num(points[2 * i + 3])}`;
  }
  const last = cps[cps.length - 1];
  d += `Q${num(last[2])} ${num(last[3])} ${num(points[2 * n - 2])} ${num(points[2 * n - 1])}`;
  return d;
};

// Triangle with its tip at (x2, y2), pointing away from (x1, y1).
const arrowHead = (x1, y1, x2, y2, length, width, color) => {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const bx = x2 - Math.cos(angle) * length;
  const by = y2 - Math.sin(angle) * length;
  const px = Math.sin(angle) * (width / 2);
  const py = -Math.cos(angle) * (width / 2);
  return `<polygon points="${num(x2)},${num(y2)} ${num(bx + px)},${num(by + py)} ${num(bx - px)},${num(by - py)}" fill="${escapeXml(color)}"/>`;
};

// Label drawn at the middle of a connector, on a white tag (as on the canvas).
const connectorLabel = (element, [x1, y1, x2, y2], measure) => {
  if (!element.text) return "";
  const fontSize = element.fontSize ?? 14;
  const lines = String(element.text).split("\n");
  const lineHeight = fontSize * LINE_HEIGHT;
  const width = Math.max(...lines.map((l) => measure(l, fontSize, "normal"))) + 8;
  const height = lines.length * lineHeight + 8;
  const cx = (x1 + x2) / 2;
  const cy = (y1 + y2) / 2;

  const spans = lines
    .map((line, i) => `<tspan x="${num(cx)}" y="${num(cy - height / 2 + 4 + i * lineHeight + lineHeight / 2)}">${escapeXml(line)}</tspan>`)
    .join("");

  return (
    `<rect x="${num(cx - width / 2)}" y="${num(cy - height / 2)}" width="${num(width)}" height="${num(height)}" rx="4" fill="#ffffff"/>` +
    `<text font-family="${escapeXml(FONT_FAMILY)}" font-size="${fontSize}" fill="${escapeXml(
      element.fontColor ?? DEFAULT_TEXT_COLOR
    )}" text-anchor="middle" dominant-baseline="central">${spans}</text>`
  );
};

const linearElement = (element, points, measure) => {
  const sw = element.strokeWidth ?? 2;
  const color = element.stroke ?? DEFAULT_STROKE;
  const isArrow = element.type === "arrow" || element.arrowEnd || element.arrowStart;
  const d =
    element.type === "freehand"
      ? freehandPath(points)
      : `M${num(points[0])} ${num(points[1])}` + points.slice(2).reduce((acc, v, i) => acc + (i % 2 === 0 ? `L${num(v)}` : ` ${num(v)}`), "");

  let svg = `<path d="${d}" fill="none" ${strokeAttrs(element, { linear: true })}/>`;

  if (isArrow && points.length >= 4) {
    const size = 8 + sw * 2;
    const n = points.length;
    if (element.arrowEnd !== false) svg += arrowHead(points[n - 4], points[n - 3], points[n - 2], points[n - 1], size, size, color);
    if (element.arrowStart) svg += arrowHead(points[2], points[3], points[0], points[1], size, size, color);
  }

  if (isConnectorType(element.type) && points.length >= 4) {
    svg += connectorLabel(element, [points[0], points[1], points[points.length - 2], points[points.length - 1]], measure);
  }
  return svg;
};

const shapeBody = (element, measure) => {
  const { width = 0, height = 0 } = element;

  switch (element.type) {
    case "rectangle":
      return `<rect width="${num(width)}" height="${num(height)}" rx="4" ${fillAttr(element.fill)} ${strokeAttrs(element)}/>` +
        boxText(element, { measure, verticalAlign: "middle" });
    case "circle":
    case "ellipse":
      return `<ellipse cx="${num(width / 2)}" cy="${num(height / 2)}" rx="${num(width / 2)}" ry="${num(height / 2)}" ${fillAttr(element.fill)} ${strokeAttrs(element)}/>` +
        boxText(element, { measure, verticalAlign: "middle" });
    case "diamond":
      return `<polygon points="${num(width / 2)},0 ${num(width)},${num(height / 2)} ${num(width / 2)},${num(height)} 0,${num(height / 2)}" stroke-linejoin="round" ${fillAttr(element.fill)} ${strokeAttrs(element)}/>` +
        boxText(element, { measure, verticalAlign: "middle" });
    case "sticky":
      return `<rect width="${num(width)}" height="${num(height)}" rx="3" fill="${escapeXml(element.fill ?? "#fef08a")}" filter="url(#sticky-shadow)"/>` +
        boxText(element, { measure, verticalAlign: "top" });
    case "text":
      return boxText(element, { measure, verticalAlign: "top" });
    case "freehand":
    case "line":
    case "arrow":
      return linearElement(element, element.points ?? [], measure);
    default:
      return "";
  }
};

/**
 * Builds an SVG document from elements.
 * Options: padding around the content, background colour (null for
 * transparent) and measure(text, fontSize, fontWeight) for text widths.
 * Returns { svg, width, height } or null when there is nothing to draw.
 */
export const elementsToSvg = (list, { padding = 32, background = "#ffffff", measure = canvasMeasure } = {}) => {
  if (list.length === 0) return null;

  const byId = Object.fromEntries(list.map((el) => [el.id, el]));
  const bounds = unionBounds(list.map((el) => elementBounds(el, byId)));
  const x = bounds.x - padding;
  const y = bounds.y - padding;
  const width = Math.max(1, bounds.width + padding * 2);
  const height = Math.max(1, bounds.height + padding * 2);

  const body = sortOrder(byId)
    .map((id) => {
      const el = byId[id];
      const opacity = el.opacity !== undefined && el.opacity < 1 ? ` opacity="${el.opacity}"` : "";

      if (isConnectorType(el.type) && (el.sourceId || el.targetId)) {
        return `<g${opacity}>${linearElement(el, connectorPoints(el, byId), measure)}</g>`;
      }

      const rotation = el.rotation ? ` rotate(${num(el.rotation)})` : "";
      return `<g transform="translate(${num(el.x ?? 0)} ${num(el.y ?? 0)})${rotation}"${opacity}>${shapeBody(el, measure)}</g>`;
    })
    .join("\n");

  const needsShadow = list.some((el) => el.type === "sticky");
  const defs = needsShadow
    ? '<defs><filter id="sticky-shadow" x="-10%" y="-10%" width="130%" height="140%"><feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#000" flood-opacity="0.12"/></filter></defs>'
    : "";
  const backdrop = background ? `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${escapeXml(background)}"/>` : "";

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${num(width)}" height="${num(height)}" viewBox="${num(x)} ${num(y)} ${num(width)} ${num(height)}">`,
    defs,
    backdrop,
    body,
    "</svg>",
  ]
    .filter(Boolean)
    .join("\n");

  return { svg, width, height };
};
