import { z } from "zod";
import { NODE_SHAPES, COLOR_NAMES } from "../../shared/diagram/builder.js";
import { stripControlChars } from "../../utils/strings.js";

// For each AI task: the JSON schema Gemini must follow (structured output)
// and a zod schema that checks the reply again on our side. The model's
// output is only ever treated as data; nothing in it is executed.

const LAYOUTS = ["layered", "radial", "grid", "sections"];
const DIRECTIONS = ["TB", "LR"];
export const MODIFY_ACTIONS = [
  "addNode",
  "updateNode",
  "removeNode",
  "addEdge",
  "updateEdge",
  "removeEdge",
  "restyle",
  "resize",
  "matchSize",
  "align",
  "distribute",
];
const SIZE_PICKS = ["largest", "smallest", "average"];
const DIMENSIONS = ["both", "width", "height"];
const ALIGN_TO = ["left", "right", "centerX", "top", "bottom", "centerY"];
const AXES = ["horizontal", "vertical"];

export const LIMITS = Object.freeze({ nodes: 60, edges: 120, sections: 12, ideas: 24, actions: 40 });

// ---------------------------------------------------------------------------
// JSON schemas sent to Gemini
//
// Kept deliberately simple: Gemini compiles the schema into a decoding
// constraint and rejects ones with "too many states" (array length limits,
// number bounds, long descriptions). Limits are stated in the prompts and
// enforced by the zod checks below instead.

const str = { type: "string" };
const strEnum = (values) => ({ type: "string", enum: [...values] });

const nodeJson = {
  type: "object",
  properties: { key: str, label: str, shape: strEnum(NODE_SHAPES), color: strEnum(COLOR_NAMES), section: str },
  required: ["key", "label"],
};

const edgeJson = {
  type: "object",
  properties: { from: str, to: str, label: str, arrow: { type: "boolean" }, dashed: { type: "boolean" } },
  required: ["from", "to"],
};

const sectionJson = {
  type: "object",
  properties: { key: str, title: str, color: strEnum(COLOR_NAMES) },
  required: ["key", "title"],
};

export const JSON_SCHEMAS = {
  generate: {
    type: "object",
    properties: {
      summary: str,
      layout: {
        type: "object",
        properties: { type: strEnum(LAYOUTS), direction: strEnum(DIRECTIONS), root: str },
        required: ["type"],
      },
      nodes: { type: "array", items: nodeJson },
      edges: { type: "array", items: edgeJson },
      sections: { type: "array", items: sectionJson },
    },
    required: ["summary", "layout", "nodes", "edges"],
  },

  brainstorm: {
    type: "object",
    properties: {
      summary: str,
      topic: str,
      groups: { type: "array", items: sectionJson },
      ideas: {
        type: "array",
        items: {
          type: "object",
          properties: { text: str, group: str, color: strEnum(COLOR_NAMES) },
          required: ["text"],
        },
      },
    },
    required: ["summary", "topic", "ideas"],
  },

  modify: {
    type: "object",
    properties: {
      summary: str,
      actions: {
        type: "array",
        items: {
          type: "object",
          properties: {
            type: strEnum(MODIFY_ACTIONS),
            id: str,
            ids: { type: "array", items: str },
            key: str,
            label: str,
            shape: strEnum(NODE_SHAPES),
            color: strEnum(COLOR_NAMES),
            near: str,
            from: str,
            to: str,
            width: { type: "number" },
            height: { type: "number" },
            scale: { type: "number" },
            fontSize: { type: "number" },
            bold: { type: "boolean" },
            dashed: { type: "boolean" },
            arrow: { type: "boolean" },
            size: strEnum(SIZE_PICKS),
            dimension: strEnum(DIMENSIONS),
            alignTo: strEnum(ALIGN_TO),
            axis: strEnum(AXES),
          },
          required: ["type"],
        },
      },
    },
    required: ["summary", "actions"],
  },

  organize: {
    type: "object",
    properties: {
      summary: str,
      layout: strEnum(["layered", "radial", "grid"]),
      direction: strEnum(DIRECTIONS),
      root: str,
      columns: { type: "integer" },
      sameSize: { type: "boolean" },
    },
    required: ["summary", "layout"],
  },

  explain: {
    type: "object",
    properties: { summary: str },
    required: ["summary"],
  },
};

// ---------------------------------------------------------------------------
// zod checks on the reply. Cosmetic fields fall back to defaults; structural
// problems fail validation and trigger one repair attempt.

const text = (max) => z.string().transform(stripControlChars).pipe(z.string().trim().max(max));
const key = text(60).pipe(z.string().min(1));
const optionalEnum = (values) => z.enum(values).optional().catch(undefined);
const summary = text(4000).catch("");
const number = z.number().finite().positive().max(100_000).optional().catch(undefined);
const flag = z.boolean().optional().catch(undefined);
// Over-long lists are trimmed rather than rejected.
const cap = (max) => (list) => list.slice(0, max);

const nodeZ = z.object({
  key,
  label: text(500),
  shape: optionalEnum(NODE_SHAPES),
  color: optionalEnum(COLOR_NAMES),
  section: text(60).optional().catch(undefined),
});

const edgeZ = z.object({
  from: key,
  to: key,
  label: text(100).optional().catch(undefined),
  arrow: z.boolean().optional().catch(undefined),
  dashed: z.boolean().optional().catch(undefined),
});

const sectionZ = z.object({ key, title: text(100), color: optionalEnum(COLOR_NAMES) });

export const REPLY_SCHEMAS = {
  generate: z.object({
    summary,
    layout: z
      .object({
        type: z.enum(LAYOUTS).catch("layered"),
        direction: optionalEnum(DIRECTIONS),
        root: text(60).optional().catch(undefined),
        columns: z.number().int().min(1).max(6).optional().catch(undefined),
      })
      .catch({ type: "layered" }),
    nodes: z.array(nodeZ).min(1, "The diagram needs at least one node").transform(cap(LIMITS.nodes)),
    edges: z.array(edgeZ).transform(cap(LIMITS.edges)).catch([]),
    sections: z.array(sectionZ).transform(cap(LIMITS.sections)).optional().catch(undefined),
  }),

  brainstorm: z.object({
    summary,
    topic: text(200),
    groups: z.array(sectionZ).transform(cap(6)).optional().catch(undefined),
    ideas: z
      .array(z.object({ text: text(300), group: text(60).optional().catch(undefined), color: optionalEnum(COLOR_NAMES) }))
      .min(1, "Give at least one idea")
      .transform(cap(LIMITS.ideas)),
  }),

  modify: z.object({
    summary,
    actions: z
      .array(
        z.object({
          // An unknown action is skipped rather than failing the whole reply.
          type: z.enum(MODIFY_ACTIONS).catch("unknown"),
          id: text(64).optional().catch(undefined),
          ids: z.array(text(64)).transform(cap(200)).optional().catch(undefined),
          key: text(60).optional().catch(undefined),
          label: text(500).optional().catch(undefined),
          shape: optionalEnum(NODE_SHAPES),
          color: optionalEnum(COLOR_NAMES),
          near: text(64).optional().catch(undefined),
          from: text(64).optional().catch(undefined),
          to: text(64).optional().catch(undefined),
          width: number,
          height: number,
          scale: number,
          fontSize: number,
          bold: flag,
          dashed: flag,
          arrow: flag,
          size: optionalEnum(SIZE_PICKS),
          dimension: optionalEnum(DIMENSIONS),
          alignTo: optionalEnum(ALIGN_TO),
          axis: optionalEnum(AXES),
        })
      )
      .transform(cap(LIMITS.actions)),
  }),

  organize: z.object({
    summary,
    layout: z.enum(["layered", "radial", "grid"]),
    direction: optionalEnum(DIRECTIONS),
    root: text(64).optional().catch(undefined),
    columns: z.number().int().min(1).max(8).optional().catch(undefined),
    sameSize: flag,
  }),

  explain: z.object({ summary: text(6000).pipe(z.string().min(1, "The explanation is empty")) }),
};
