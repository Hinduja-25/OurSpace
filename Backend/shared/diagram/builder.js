// Turns a semantic diagram spec into ordinary, editable board elements.
// Used for templates (frontend) and AI-generated diagrams (backend), so both
// produce the same structure.
//
// Spec:
// {
//   layout: { type: "layered", direction: "TB" | "LR" } | { type: "radial", root }
//         | { type: "grid", columns } | { type: "sections", columns, nodeColumns },
//   nodes: [{ key, label, shape?, color?, fontSize?, bold?, align?, section?, width?, height? }],
//   edges: [{ from, to, label?, arrow? (default true), dashed?, hidden? }],
//   sections: [{ key, title, color?, columns? }]   // for the "sections" layout
// }

import { STICKY_COLORS, LIMITS } from "../elements.js";
import { anchorPoint, getBounds, getCenter, unionBounds } from "../geometry.js";
import { layeredLayout, radialLayout, gridLayout, sectionsLayout } from "./layouts.js";

export const NODE_SHAPES = Object.freeze(["rectangle", "ellipse", "circle", "diamond", "sticky", "text"]);

export const PALETTE = Object.freeze({
  white: { fill: "#ffffff", stroke: "#1f2937" },
  gray: { fill: "#f4f4f5", stroke: "#71717a" },
  blue: { fill: "#dbeafe", stroke: "#3b82f6" },
  green: { fill: "#dcfce7", stroke: "#22c55e" },
  yellow: { fill: "#fef9c3", stroke: "#ca8a04" },
  orange: { fill: "#ffedd5", stroke: "#f97316" },
  red: { fill: "#fee2e2", stroke: "#ef4444" },
  purple: { fill: "#f3e8ff", stroke: "#a855f7" },
  teal: { fill: "#ccfbf1", stroke: "#14b8a6" },
  pink: { fill: "#fce7f3", stroke: "#ec4899" },
});

export const COLOR_NAMES = Object.freeze(Object.keys(PALETTE));

const STICKY_BY_COLOR = {
  yellow: STICKY_COLORS[0],
  pink: STICKY_COLORS[1],
  red: STICKY_COLORS[1],
  blue: STICKY_COLORS[2],
  purple: STICKY_COLORS[2],
  green: STICKY_COLORS[3],
  teal: STICKY_COLORS[3],
  orange: STICKY_COLORS[4],
};

const TEXT_COLOR = "#1f2937";
const BASE_SIZES = {
  rectangle: [180, 72],
  ellipse: [170, 80],
  circle: [100, 100],
  diamond: [200, 110],
  sticky: [180, 150],
  text: [220, 36],
};
const PADDING = { sticky: 28, text: 4 };
const MAX_NODE_WIDTH = 420;
const CHAR_WIDTH = 0.56; // average glyph width relative to font size
const LINE_HEIGHT = 1.25;

const round = (value) => Math.round(value * 100) / 100;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Estimates the box a label needs. Diamonds and ellipses only use part of
// their box for text, so they get extra room.
const nodeSize = ({ shape, label, fontSize }) => {
  const [baseW, baseH] = BASE_SIZES[shape];
  const padding = PADDING[shape] ?? 16;
  const lines = label.split("\n");
  const charW = fontSize * CHAR_WIDTH;
  const longest = Math.max(...lines.map((l) => l.length), 1);
  const inset = shape === "diamond" ? 1.7 : shape === "ellipse" || shape === "circle" ? 1.35 : 1;

  let width = clamp(longest * charW * inset + padding + 8, baseW, MAX_NODE_WIDTH);
  if (shape === "circle") width = Math.max(width, baseW);

  const textWidth = width / inset - padding;
  const wrapped = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * charW) / textWidth)), 0);
  let height = Math.max(baseH, wrapped * fontSize * LINE_HEIGHT * inset + padding + 8);

  if (shape === "circle") {
    const size = Math.max(width, height);
    width = size;
    height = size;
  }
  return { width: Math.round(width), height: Math.round(height) };
};

const normalizeNode = (node) => {
  const shape = NODE_SHAPES.includes(node.shape) ? node.shape : "rectangle";
  const label = String(node.label ?? "").slice(0, LIMITS.maxTextLength);
  const fontSize = clamp(Number(node.fontSize) || (shape === "sticky" ? 16 : 16), LIMITS.minFontSize, 64);
  const size = nodeSize({ shape, label, fontSize });

  return {
    ...node,
    key: String(node.key),
    shape,
    label,
    fontSize,
    color: PALETTE[node.color] ? node.color : shape === "sticky" ? "yellow" : "white",
    width: Number(node.width) > 0 ? Number(node.width) : size.width,
    height: Number(node.height) > 0 ? Number(node.height) : size.height,
  };
};

const runLayout = (spec, nodes, edges) => {
  const layout = spec.layout ?? { type: "layered" };

  switch (layout.type) {
    case "radial":
      return { positions: radialLayout(nodes, edges, { root: layout.root }) };
    case "grid":
      return { positions: gridLayout(nodes, { columns: layout.columns }) };
    case "sections":
      return sectionsLayout(nodes, spec.sections ?? [], { columns: layout.columns, nodeColumns: layout.nodeColumns });
    case "layered":
    default:
      return {
        positions: layeredLayout(nodes, edges, {
          direction: layout.direction === "LR" ? "LR" : "TB",
          rankGap: edges.some((e) => e.label) ? 90 : 70,
        }),
      };
  }
};

// Fill/stroke attributes for a palette colour on an element of `type`.
export const colorPatch = (type, colorName) => {
  const colors = PALETTE[colorName];
  if (!colors) return {};
  if (type === "sticky") return { fill: STICKY_BY_COLOR[colorName] ?? STICKY_COLORS[0] };
  if (type === "text") return { fontColor: colorName === "white" ? TEXT_COLOR : colors.stroke };
  if (type === "line" || type === "arrow" || type === "freehand") return { stroke: colors.stroke };
  return { fill: colors.fill, stroke: colors.stroke };
};

// A connector from one box to another, attached at both ends.
// `source` and `target` are box elements ({ id, type, x, y, width, height }).
export const connectorElement = ({ id, source, target, label, arrow = true, dashed = false, zIndex }) => {
  const start = anchorPoint(source, getCenter(getBounds(target)));
  const end = anchorPoint(target, getCenter(getBounds(source)));

  return {
    id,
    type: arrow ? "arrow" : "line",
    x: round(start.x),
    y: round(start.y),
    points: [0, 0, round(end.x - start.x), round(end.y - start.y)],
    zIndex,
    stroke: "#52525b",
    strokeWidth: 2,
    dash: dashed ? "dashed" : "solid",
    arrowStart: false,
    arrowEnd: arrow,
    sourceId: source.id,
    targetId: target.id,
    ...(label ? { text: String(label).slice(0, 200), fontSize: 14, fontColor: TEXT_COLOR } : {}),
  };
};

// One node element sized for its label, e.g. when the AI adds a node to an
// existing diagram. Top-left at (x, y).
export const buildNode = (spec, { id, x, y, zIndex }) => nodeElement(normalizeNode(spec), { id, x, y, zIndex });

// Width and height a node would get, without creating it.
export const nodeBox = (spec) => {
  const node = normalizeNode(spec);
  return { width: node.width, height: node.height };
};

const nodeElement = (node, { id, x, y, zIndex }) => {
  const colors = PALETTE[node.color];
  const base = {
    id,
    type: node.shape,
    x: round(x),
    y: round(y),
    width: node.width,
    height: node.height,
    zIndex,
    text: node.label,
    fontSize: node.fontSize,
    fontColor: TEXT_COLOR,
    fontWeight: node.bold ? "bold" : "normal",
  };

  if (node.shape === "sticky") {
    return { ...base, fill: STICKY_BY_COLOR[node.color] ?? STICKY_COLORS[0], align: node.align ?? "left" };
  }
  if (node.shape === "text") {
    return { ...base, align: node.align ?? "left" };
  }
  return {
    ...base,
    fill: colors.fill,
    stroke: colors.stroke,
    strokeWidth: 2,
    dash: node.dashed ? "dashed" : "solid",
    align: node.align ?? "center",
  };
};

/**
 * Builds elements from a spec.
 * Options: createId() for element IDs, center (world point the diagram is
 * centred on) and zStart (zIndex of the lowest new element).
 * Returns { elements, idByKey, bounds }.
 */
export const buildDiagram = (spec, { createId, center = { x: 0, y: 0 }, zStart = 1 } = {}) => {
  const seen = new Set();
  const nodes = (spec.nodes ?? [])
    .map(normalizeNode)
    .filter((n) => n.key && !seen.has(n.key) && seen.add(n.key));
  const keys = new Set(nodes.map((n) => n.key));
  const edges = (spec.edges ?? [])
    .map((e) => ({ ...e, from: String(e.from), to: String(e.to) }))
    .filter((e) => keys.has(e.from) && keys.has(e.to) && e.from !== e.to);

  if (nodes.length === 0) return { elements: [], idByKey: new Map(), bounds: null };

  const { positions, sections = new Map() } = runLayout(spec, nodes, edges);

  // Centre everything on `center`.
  const boxes = [
    ...nodes.map((n) => ({ ...positions.get(n.key), width: n.width, height: n.height })),
    ...sections.values(),
  ];
  const layoutBounds = unionBounds(boxes);
  const dx = center.x - (layoutBounds.x + layoutBounds.width / 2);
  const dy = center.y - (layoutBounds.y + layoutBounds.height / 2);

  let z = zStart;
  const elements = [];
  const idByKey = new Map(nodes.map((n) => [n.key, createId()]));

  // Sections at the back: a tinted panel and a title.
  for (const section of spec.sections ?? []) {
    const rect = sections.get(section.key);
    if (!rect) continue;
    const colors = PALETTE[section.color] ?? PALETTE.gray;
    elements.push({
      id: createId(),
      type: "rectangle",
      x: round(rect.x + dx),
      y: round(rect.y + dy),
      width: rect.width,
      height: rect.height,
      zIndex: z++,
      fill: colors.fill,
      stroke: colors.stroke,
      strokeWidth: 1.5,
      dash: "solid",
      opacity: 0.9,
    });
    elements.push({
      id: createId(),
      type: "text",
      x: round(rect.x + dx + 18),
      y: round(rect.y + dy + 14),
      width: Math.max(rect.width - 36, 40),
      height: 26,
      zIndex: z++,
      text: String(section.title ?? "").slice(0, 200),
      fontSize: 18,
      fontColor: TEXT_COLOR,
      fontWeight: "bold",
      align: "left",
    });
  }

  const nodeElements = new Map(
    nodes.map((n) => {
      const p = positions.get(n.key);
      return [n.key, { node: n, x: p.x + dx, y: p.y + dy }];
    })
  );

  // Connectors under the nodes they join.
  for (const edge of edges) {
    if (edge.hidden) continue;
    const source = nodeElements.get(edge.from);
    const target = nodeElements.get(edge.to);
    const box = (entry, key) => ({
      id: idByKey.get(key),
      type: entry.node.shape,
      x: entry.x,
      y: entry.y,
      width: entry.node.width,
      height: entry.node.height,
    });

    elements.push(
      connectorElement({
        id: createId(),
        source: box(source, edge.from),
        target: box(target, edge.to),
        label: edge.label,
        arrow: edge.arrow !== false,
        dashed: Boolean(edge.dashed),
        zIndex: z++,
      })
    );
  }

  for (const [key, { node, x, y }] of nodeElements) {
    elements.push(nodeElement(node, { id: idByKey.get(key), x, y, zIndex: z++ }));
  }

  const bounds = unionBounds(boxes.map((b) => ({ ...b, x: b.x + dx, y: b.y + dy })));
  return { elements, idByKey, bounds };
};
