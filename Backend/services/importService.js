import crypto from "node:crypto";
import { z } from "zod";
import { LIMITS } from "../shared/elements.js";
import { elementSchema } from "../validation/element.js";
import { AppError } from "../utils/AppError.js";

// Board files exported by ourSpace. "whiteboard" is accepted as an older name.
export const EXPORT_FORMATS = Object.freeze(["ourspace", "whiteboard"]);
export const EXPORT_VERSION = 1;

export const boardFileSchema = z.object(
  {
    format: z.enum(EXPORT_FORMATS, { error: "This is not an ourSpace board file" }),
    version: z.literal(EXPORT_VERSION, { error: "This board file version is not supported" }),
    title: z.string().max(200).optional(),
    elements: z
      .array(z.unknown(), { error: "This board file has no element list" })
      .max(LIMITS.maxElementsPerBoard, `A board file can hold at most ${LIMITS.maxElementsPerBoard} elements`),
  },
  { error: "This is not an ourSpace board file" }
);

export const importBodySchema = z.object({ file: boardFileSchema });

// Fields the server manages; present in exports but never imported.
const SERVER_FIELDS = ["version", "createdBy", "updatedBy", "createdAt", "updatedAt", "_id", "boardId"];

const withoutServerFields = (raw) => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const copy = { ...raw };
  for (const field of SERVER_FIELDS) delete copy[field];
  return copy;
};

/**
 * Validates a board file and returns its elements ready to insert:
 * - each element is checked with the same schema as every other write;
 *   invalid ones are skipped and counted,
 * - every element, group and connector reference gets a new ID, so importing
 *   the same file twice (or into the board it came from) never collides,
 * - connectors pointing at skipped elements keep their drawn position.
 * Positions are unchanged; the client places the result where the user is looking.
 */
export const prepareImport = (file, { existingCount = 0, createId = () => crypto.randomUUID() } = {}) => {
  const valid = [];
  let skipped = 0;

  for (const raw of file.elements) {
    const parsed = elementSchema.safeParse(withoutServerFields(raw));
    if (parsed.success) valid.push(parsed.data);
    else skipped += 1;
  }

  if (valid.length === 0) {
    throw new AppError(
      400,
      file.elements.length === 0 ? "This board file is empty" : "None of the elements in this file are valid",
      "IMPORT_EMPTY"
    );
  }

  if (existingCount + valid.length > LIMITS.maxElementsPerBoard) {
    throw new AppError(
      400,
      `A board can hold at most ${LIMITS.maxElementsPerBoard} elements. This file has ${valid.length} and the board already has ${existingCount}.`,
      "LIMIT"
    );
  }

  // Duplicate IDs inside a file: keep the first.
  const idMap = new Map();
  const unique = valid.filter((el) => !idMap.has(el.id) && idMap.set(el.id, createId()));
  const groupMap = new Map();
  const newGroup = (groupId) => {
    if (!groupMap.has(groupId)) groupMap.set(groupId, createId());
    return groupMap.get(groupId);
  };

  const elements = unique.map((el) => {
    const copy = { ...el, id: idMap.get(el.id) };
    if (el.groupId) copy.groupId = newGroup(el.groupId);
    if (el.sourceId !== undefined) copy.sourceId = el.sourceId ? (idMap.get(el.sourceId) ?? null) : null;
    if (el.targetId !== undefined) copy.targetId = el.targetId ? (idMap.get(el.targetId) ?? null) : null;
    return copy;
  });

  return { elements, skipped: skipped + (valid.length - unique.length) };
};
