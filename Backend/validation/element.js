import { z } from "zod";
import {
  ELEMENT_TYPES,
  DASH_STYLES,
  FONT_WEIGHTS,
  TEXT_ALIGNS,
  LIMITS,
  isBoxType,
  isPointType,
} from "../shared/elements.js";
import { stripControlChars } from "../utils/strings.js";

const coordinate = z.number().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate);
const size = z.number().min(0).max(LIMITS.maxSize);

export const color = z
  .string()
  .regex(
    /^(#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})|transparent)$/,
    "Invalid colour"
  );

export const elementId = z
  .string()
  .min(1)
  .max(LIMITS.maxIdLength)
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid element ID");

const points = z
  .array(coordinate)
  .max(LIMITS.maxPoints, `At most ${LIMITS.maxPoints / 2} points`)
  .refine((list) => list.length % 2 === 0, "Points must be x,y pairs");

const text = z
  .string()
  .max(LIMITS.maxTextLength)
  .transform(stripControlChars);

// Every attribute a client may set. Unknown keys are rejected (strict object),
// which also keeps attribute names safe to use in MongoDB update paths.
const attributeShape = {
  x: coordinate,
  y: coordinate,
  width: size,
  height: size,
  rotation: z.number().min(-360).max(360),
  points,
  fill: color,
  stroke: color,
  strokeWidth: z.number().min(0).max(LIMITS.maxStrokeWidth),
  opacity: z.number().min(0).max(1),
  dash: z.enum(DASH_STYLES),
  zIndex: z.number().min(-1e9).max(1e9),
  groupId: elementId.nullable(),
  text,
  fontSize: z.number().min(LIMITS.minFontSize).max(LIMITS.maxFontSize),
  fontColor: color,
  fontWeight: z.enum(FONT_WEIGHTS),
  align: z.enum(TEXT_ALIGNS),
  sourceId: elementId.nullable(),
  targetId: elementId.nullable(),
  arrowStart: z.boolean(),
  arrowEnd: z.boolean(),
  locked: z.boolean(),
};

const optionalAttributes = Object.fromEntries(
  Object.entries(attributeShape).map(([key, schema]) => [key, schema.optional()])
);

// Checks the attributes that a fully formed element of this type must have.
const checkTypeRequirements = (element, ctx) => {
  const require = (key) => {
    if (element[key] === undefined) {
      ctx.addIssue({ code: "custom", path: [key], message: `${key} is required for ${element.type}` });
    }
  };

  require("x");
  require("y");

  if (isBoxType(element.type)) {
    require("width");
    require("height");
  }

  if (isPointType(element.type)) {
    const minNumbers = element.type === "freehand" ? 2 : 4;
    if (!Array.isArray(element.points) || element.points.length < minNumbers) {
      ctx.addIssue({
        code: "custom",
        path: ["points"],
        message: `${element.type} needs at least ${minNumbers / 2} point(s)`,
      });
    }
  }

  if (element.sourceId && element.sourceId === element.id) {
    ctx.addIssue({ code: "custom", path: ["sourceId"], message: "An element cannot connect to itself" });
  }
};

export const elementSchema = z
  .strictObject({
    id: elementId,
    type: z.enum(ELEMENT_TYPES),
    ...optionalAttributes,
  })
  .superRefine(checkTypeRequirements);

export const patchSchema = z
  .strictObject(optionalAttributes)
  .refine((patch) => Object.keys(patch).length > 0, "Patch must change at least one attribute");

// Validates an element produced by merging a patch into stored attributes.
export const validateMergedElement = (element) => elementSchema.safeParse(element);

const opId = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, "Invalid operation ID");

export const operationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    opId,
    kind: z.literal("create"),
    element: elementSchema,
  }),
  z.strictObject({
    opId,
    kind: z.literal("update"),
    elementId,
    baseVersion: z.number().int().min(1),
    patch: patchSchema,
  }),
  z.strictObject({
    opId,
    kind: z.literal("delete"),
    elementId,
    baseVersion: z.number().int().min(1).optional(),
  }),
  z.strictObject({
    opId,
    kind: z.literal("batch-create"),
    elements: z
      .array(elementSchema)
      .min(1)
      .max(LIMITS.maxBatchCreate)
      .refine((list) => new Set(list.map((el) => el.id)).size === list.length, "Element IDs must be unique"),
  }),
]);

// Splits a validated element into the stored attrs and its identity.
export const toStoredAttrs = (element) => {
  const { id, type, ...attrs } = element;
  return { id, type, attrs };
};

export const formatZodError = (error) =>
  error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
