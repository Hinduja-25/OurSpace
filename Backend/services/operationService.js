import Element, { serializeElement } from "../models/element.js";
import Board from "../models/board.js";
import { can } from "../shared/permissions.js";
import { LIMITS } from "../shared/elements.js";
import {
  operationSchema,
  validateMergedElement,
  toStoredAttrs,
  formatZodError,
} from "../validation/element.js";
import { checkUpdate } from "./conflict.js";
import { OpCache } from "./opCache.js";
import { withBoardLock } from "./boardLock.js";
import { forbidden } from "../utils/AppError.js";

// The single write path for canvas elements. REST, Socket.IO, templates,
// AI "apply" and JSON import all go through applyOperations, so validation,
// permissions, de-duplication, versioning and persistence live in one place.

export const opCache = new OpCache();

const MAX_UPDATE_ATTEMPTS = 3;
const BOARD_TOUCH_INTERVAL_MS = 5000;
const lastBoardTouch = new Map();

const failure = (op, code, message, extra = {}) => ({
  opId: op?.opId,
  kind: op?.kind,
  ...(typeof op?.elementId === "string" ? { elementId: op.elementId } : {}),
  ok: false,
  error: { code, message, ...extra.error },
  ...(extra.current !== undefined ? { current: extra.current } : {}),
});

// Records board activity at most once every few seconds per board.
const touchBoard = async (boardId) => {
  const key = boardId.toString();
  const now = Date.now();

  if (now - (lastBoardTouch.get(key) ?? 0) < BOARD_TOUCH_INTERVAL_MS) return;

  lastBoardTouch.set(key, now);
  await Board.updateOne({ _id: boardId }, { $set: { lastActivityAt: new Date(now) } });
};

const createOne = async (boardId, userId, element) => {
  const { id, type, attrs } = toStoredAttrs(element);

  try {
    const doc = await Element.create({
      boardId,
      id,
      type,
      attrs,
      version: 1,
      fieldVersions: {},
      createdBy: userId,
      updatedBy: userId,
    });

    return { ok: true, element: serializeElement(doc) };
  } catch (error) {
    if (error.code !== 11000) throw error;

    const existing = await Element.findOne({ boardId, id }).lean();

    // A replay of this user's own create (e.g. after a reconnect once the op
    // cache has expired) is treated as already applied.
    if (existing && existing.createdBy.toString() === userId && existing.type === type) {
      return { ok: true, element: serializeElement(existing) };
    }

    return { ok: false, code: "EXISTS", message: "An element with this ID already exists" };
  }
};

const applyCreate = async (ctx, op) => {
  if (ctx.elementCount + 1 > LIMITS.maxElementsPerBoard) {
    return failure(op, "LIMIT", `A board can hold at most ${LIMITS.maxElementsPerBoard} elements`);
  }

  const result = await createOne(ctx.boardId, ctx.userId, op.element);

  if (!result.ok) return failure(op, result.code, result.message);

  ctx.elementCount += 1;
  return { opId: op.opId, kind: op.kind, ok: true, element: result.element };
};

const applyBatchCreate = async (ctx, op) => {
  if (ctx.elementCount + op.elements.length > LIMITS.maxElementsPerBoard) {
    return failure(op, "LIMIT", `A board can hold at most ${LIMITS.maxElementsPerBoard} elements`);
  }

  const ids = op.elements.map((element) => element.id);
  const clash = await Element.exists({ boardId: ctx.boardId, id: { $in: ids } });

  if (clash) {
    return failure(op, "EXISTS", "One or more element IDs already exist on this board");
  }

  const docs = op.elements.map((element) => {
    const { id, type, attrs } = toStoredAttrs(element);
    return {
      boardId: ctx.boardId,
      id,
      type,
      attrs,
      version: 1,
      fieldVersions: {},
      createdBy: ctx.userId,
      updatedBy: ctx.userId,
    };
  });

  const inserted = await Element.insertMany(docs, { ordered: true });

  ctx.elementCount += inserted.length;
  return { opId: op.opId, kind: op.kind, ok: true, elements: inserted.map(serializeElement) };
};

const applyUpdate = async (ctx, op) => {
  for (let attempt = 0; attempt < MAX_UPDATE_ATTEMPTS; attempt += 1) {
    const current = await Element.findOne({ boardId: ctx.boardId, id: op.elementId }).lean();

    if (!current) {
      return failure(op, "NOT_FOUND", "This element was deleted", { current: null });
    }

    const check = checkUpdate({
      currentVersion: current.version,
      fieldVersions: current.fieldVersions,
      patch: op.patch,
      baseVersion: op.baseVersion,
    });

    if (!check.ok) {
      return failure(
        op,
        check.reason,
        check.reason === "CONFLICT"
          ? "Someone else changed this element first"
          : "Unknown element version",
        { error: { fields: check.fields }, current: serializeElement(current) }
      );
    }

    // Validate the element as it would look after the patch (e.g. a line
    // cannot lose its points), so stored elements are always well formed.
    const merged = validateMergedElement({
      id: current.id,
      type: current.type,
      ...current.attrs,
      ...op.patch,
    });

    if (!merged.success) {
      return failure(op, "INVALID", "The change would make this element invalid", {
        error: { issues: formatZodError(merged.error) },
      });
    }

    const $set = { version: check.nextVersion, updatedBy: ctx.userId };

    for (const [field, value] of Object.entries(op.patch)) {
      $set[`attrs.${field}`] = value;
      $set[`fieldVersions.${field}`] = check.nextVersion;
    }

    // The version filter guards against a concurrent writer outside this process.
    const result = await Element.updateOne({ _id: current._id, version: current.version }, { $set });

    if (result.modifiedCount === 1) {
      return {
        opId: op.opId,
        kind: op.kind,
        ok: true,
        element: serializeElement({
          ...current,
          attrs: { ...current.attrs, ...op.patch },
          version: check.nextVersion,
          updatedBy: ctx.userId,
        }),
      };
    }
  }

  const latest = await Element.findOne({ boardId: ctx.boardId, id: op.elementId }).lean();
  return failure(op, "CONFLICT", "Someone else changed this element first", {
    current: latest ? serializeElement(latest) : null,
  });
};

// Delete wins over concurrent updates, and deleting an already deleted
// element succeeds, so retries are harmless.
const applyDelete = async (ctx, op) => {
  const result = await Element.deleteOne({ boardId: ctx.boardId, id: op.elementId });

  ctx.elementCount -= result.deletedCount;
  return { opId: op.opId, kind: op.kind, ok: true, elementId: op.elementId };
};

const HANDLERS = {
  create: applyCreate,
  "batch-create": applyBatchCreate,
  update: applyUpdate,
  delete: applyDelete,
};

/**
 * Applies a list of element operations to a board, in order.
 * Returns one result per operation: { opId, kind, ok, element | elements | elementId }
 * or { opId, kind, ok: false, error: { code, message }, current? }.
 * Throws 403 when the role cannot edit.
 */
export const applyOperations = async ({ boardId, userId, role, ops }) => {
  if (!can(role, "editElements")) {
    throw forbidden("Viewers cannot modify this board");
  }

  const boardKey = boardId.toString();

  return withBoardLock(boardKey, async () => {
    const ctx = {
      boardId,
      userId: userId.toString(),
      elementCount: await Element.countDocuments({ boardId }),
    };

    const results = [];
    let changed = false;

    for (const rawOp of ops) {
      const parsed = operationSchema.safeParse(rawOp);

      if (!parsed.success) {
        results.push(
          failure(rawOp, "INVALID", "Invalid operation", {
            error: { issues: formatZodError(parsed.error) },
          })
        );
        continue;
      }

      const op = parsed.data;
      const cached = opCache.get(boardKey, op.opId);

      if (cached) {
        results.push({ ...cached, duplicate: true });
        continue;
      }

      const result = await HANDLERS[op.kind](ctx, op);

      opCache.set(boardKey, op.opId, result);
      results.push(result);
      changed ||= result.ok;
    }

    if (changed) await touchBoard(boardId);

    return results;
  });
};

export const loadBoardElements = async (boardId) => {
  const docs = await Element.find({ boardId }).sort({ "attrs.zIndex": 1, createdAt: 1 }).lean();
  return docs.map(serializeElement);
};
