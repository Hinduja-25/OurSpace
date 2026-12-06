import { can } from "@shared/permissions.js";
import { BOX_TYPES, CONNECTOR_TYPES } from "@shared/elements.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { toast } from "../stores/toastStore.js";
import { boardsApi } from "../api/endpoints.js";
import { errorMessage } from "../api/client.js";
import { createId } from "../lib/id.js";
import { History, planHistoryApply } from "./history.js";
import { SyncEngine } from "./syncEngine.js";
import { layerPatches } from "./layering.js";
import {
  toWire,
  pick,
  maxZ,
  cloneElements,
  connectorsAttachedTo,
  connectorsBetween,
  expandGroups,
} from "./elementUtils.js";

// Every change to board elements goes through this module:
// it updates the store optimistically, queues the change for the server and
// records it in this user's undo history.

let session = null;

const board = () => useBoardStore.getState();
const canEdit = () => can(board().role, "editElements");

const syncHistoryState = () => {
  useUiStore.getState().setHistoryState(Boolean(session?.history.canUndo), Boolean(session?.history.canRedo));
};

// ---------------------------------------------------------------------------
// Session

const handleResults = (results, ops) => {
  const store = board();
  const opsById = new Map(ops.map((op) => [op.opId, op]));
  let conflicts = 0;
  let failure = null;

  let reload = false;

  for (const result of results) {
    if (result.ok) {
      if (result.element) store.confirmElement(result.element.id, result.element);
      for (const element of result.elements ?? []) store.confirmElement(element.id, element);
      continue;
    }

    const op = opsById.get(result.opId);
    const code = result.error?.code;

    if (code === "CONFLICT" || code === "INVALID_BASE_VERSION") {
      // First committed change wins: adopt the server's version.
      if (result.current) store.putElements([result.current]);
      conflicts += 1;
    } else if (code === "NOT_FOUND") {
      if (op?.elementId) store.removeElements([op.elementId]);
    } else if (code === "FORBIDDEN" || code === "EXISTS") {
      // Edit access changed (a permission update explains it) or the server
      // already has these elements: show what the server has.
      reload = true;
    } else {
      failure = result.error?.message ?? "A change could not be saved";
    }
  }

  if (conflicts > 0) {
    toast.info("Someone else changed an element first. Showing their latest version.");
  }

  if (failure) {
    toast.error(`${failure}. Reloading the board.`);
  }

  if (failure || reload) resync();
};

const handleFatal = (error) => {
  const status = error?.response?.status;

  if (status === 401) return; // handled globally (session expired)

  if (status === 404) {
    useBoardStore.getState().setBoard({ deleted: true });
    return;
  }

  toast.error(errorMessage(error, "Your latest change could not be saved"));
  resync();
};

const restSend = (boardId) => (ops) => boardsApi.applyOperations(boardId, ops).then((data) => data.results);

/**
 * Starts the editing session for a board.
 * `send(ops)` delivers operations and resolves to per-op results; it defaults
 * to the REST endpoint. `paused` holds changes until resumeSync().
 */
export const startSession = ({ boardId, userId, send = restSend(boardId), paused = false, maxBatch }) => {
  const history = new History();

  // A closed session may still be flushing; it must not touch the next board.
  const active = (fn) => (...args) => {
    if (session?.engine === engine) fn(...args);
  };

  const engine = new SyncEngine({
    send,
    versionOf: (id) => board().elements[id]?.version,
    toWire,
    onResults: active(handleResults),
    onFatal: active(handleFatal),
    onStateChange: active((state) => board().setSaveState(state)),
    paused,
    maxBatch,
  });

  session = { boardId, userId, history, engine };
  board().setSaveState(engine.state);
  syncHistoryState();
};

export const endSession = async () => {
  const current = session;
  session = null;
  syncHistoryState();
  await current?.engine.close();
};

export const hasUnsavedChanges = () => Boolean(session?.engine.hasPending());
export const flushChanges = () => session?.engine.flushNow();

// Controls used by the real-time connection.
export const pauseSync = () => session?.engine.pause();
export const resumeSync = () => session?.engine.resume();
export const pendingOverlay = (id) => session?.engine.pendingOverlay(id) ?? new Map();
export const dropPending = (id) => session?.engine.dropPending(id);

// After losing edit access: unsent changes can no longer be saved, and undo
// would only produce more of them.
export const discardLocalChanges = () => {
  if (!session) return;
  session.engine.discardPending();
  session.history.clear();
  syncHistoryState();
};

// Replaces local state with the server's (after an unrecoverable error or a
// permission change).
export const resync = async () => {
  if (!session) return;
  const { boardId } = session;

  try {
    const data = await boardsApi.get(boardId);
    if (session?.boardId !== boardId) return;

    session.engine.discardPending();
    const selected = board().selectedIds;
    board().load(data);
    board().setSelection(selected.filter((id) => data.elements.some((el) => el.id === id)));
  } catch (error) {
    if (error?.response?.status === 403) {
      board().setRole(null);
    } else if (error?.response?.status === 404) {
      board().setBoard({ deleted: true });
    }
  }
};

// ---------------------------------------------------------------------------
// Core change application

/**
 * Applies creates, updates ([{ id, patch, before? }]) and deletes (IDs).
 * `before` overrides the recorded previous values, for changes that were
 * already previewed locally (dragging, transforming).
 */
export const applyChanges = ({ creates = [], updates = [], deletes = [] }, { record = true, mergeKey } = {}) => {
  if (!session || !canEdit()) return false;

  const store = board();
  const { elements } = store;
  const changes = [];

  const created = creates.map((el) => ({ ...toWire(el), createdBy: session.userId }));
  for (const el of created) changes.push({ id: el.id, before: null, after: toWire(el) });

  const updated = updates.filter((u) => elements[u.id] && Object.keys(u.patch).length > 0);
  for (const u of updated) {
    changes.push({ id: u.id, before: u.before ?? pick(elements[u.id], Object.keys(u.patch)), after: { ...u.patch } });
  }

  const deleted = [...new Set(deletes)].filter((id) => elements[id]);
  for (const id of deleted) changes.push({ id, before: toWire(elements[id]), after: null });

  if (changes.length === 0) return false;

  store.putElements(created);
  store.patchElements(updated);
  store.removeElements(deleted);

  for (const el of created) session.engine.create(toWire(el));
  for (const u of updated) session.engine.update(u.id, u.patch);
  for (const id of deleted) session.engine.remove(id);

  if (record) {
    session.history.record(changes, { mergeKey });
    syncHistoryState();
  }

  return true;
};

export const createElements = (list, options) => applyChanges({ creates: list }, options);
export const updateElements = (updates, options) => applyChanges({ updates }, options);
export const deleteElements = (ids, options) => applyChanges({ deletes: ids }, options);

// Local-only change shown while a gesture is in progress (no sync, no history).
export const previewUpdates = (updates) => {
  if (canEdit()) board().patchElements(updates);
};

// ---------------------------------------------------------------------------
// Undo / redo

const runHistory = (direction) => {
  if (!session || !canEdit()) return;

  const entry = direction === "undo" ? session.history.takeUndo() : session.history.takeRedo();
  if (!entry) return;

  const plan = planHistoryApply(entry, direction, board().elements);
  applyChanges(plan, { record: false });
  syncHistoryState();

  if (plan.skipped > 0) {
    toast.info("Some changes were kept because a collaborator edited them after you.");
  }
};

export const undo = () => runHistory("undo");
export const redo = () => runHistory("redo");

// ---------------------------------------------------------------------------
// Selection-based commands

const selectedElements = () => {
  const { selectedIds, elements } = board();
  return selectedIds.map((id) => elements[id]).filter(Boolean);
};

export const selectAll = () => board().setSelection(board().order);

export const deleteSelected = () => {
  const { selectedIds, elements } = board();
  if (selectedIds.length === 0) return;
  deleteElements([...selectedIds, ...connectorsAttachedTo(selectedIds, elements)]);
  board().clearSelection();
};

export const duplicateSelected = () => {
  const { selectedIds, elements } = board();
  if (selectedIds.length === 0) return;

  const ids = [...selectedIds, ...connectorsBetween(selectedIds, elements)];
  const source = board()
    .order.filter((id) => ids.includes(id))
    .map((id) => elements[id]);
  const copies = cloneElements(source, { createId, zStart: maxZ(elements) + 1 });

  if (createElements(copies)) board().setSelection(copies.map((c) => c.id));
};

export const groupSelected = () => {
  const ids = board().selectedIds;
  if (ids.length < 2) return;
  const groupId = createId();
  updateElements(ids.map((id) => ({ id, patch: { groupId } })));
};

export const ungroupSelected = () => {
  updateElements(selectedElements().filter((el) => el.groupId).map((el) => ({ id: el.id, patch: { groupId: null } })));
};

export const setLockedSelected = (locked) => {
  updateElements(selectedElements().map((el) => ({ id: el.id, patch: { locked } })));
};

// direction: "forward" | "backward" | "front" | "back"
export const layerSelected = (direction) => {
  const { order, selectedIds, elements } = board();
  updateElements(layerPatches(direction, order, selectedIds, (id) => elements[id]?.zIndex ?? 0));
};

export const nudgeSelected = (dx, dy) => {
  const movable = selectedElements().filter((el) => !el.locked && !el.sourceId && !el.targetId);
  updateElements(
    movable.map((el) => ({ id: el.id, patch: { x: el.x + dx, y: el.y + dy } })),
    { mergeKey: "nudge" }
  );
};

export const clearBoard = () => {
  deleteElements(board().order);
  board().clearSelection();
};

// Selects elements, widening the selection to whole groups.
export const selectIds = (ids, { additive = false } = {}) => {
  const { elements, selectedIds } = board();
  const expanded = expandGroups(ids, elements);
  board().setSelection(additive ? [...selectedIds, ...expanded] : expanded);
};

// ---------------------------------------------------------------------------
// Styling

const STROKE_TYPES = new Set(["rectangle", "circle", "ellipse", "diamond", "freehand", "line", "arrow"]);
const FILL_TYPES = new Set(["rectangle", "circle", "ellipse", "diamond", "sticky"]);
const TEXT_TYPES = new Set(BOX_TYPES);
const ARROW_TYPES = new Set(CONNECTOR_TYPES);

const APPLIES_TO = {
  stroke: STROKE_TYPES,
  strokeWidth: STROKE_TYPES,
  dash: STROKE_TYPES,
  fill: FILL_TYPES,
  fontSize: TEXT_TYPES,
  fontColor: TEXT_TYPES,
  fontWeight: TEXT_TYPES,
  align: TEXT_TYPES,
  arrowStart: ARROW_TYPES,
  arrowEnd: ARROW_TYPES,
};

export const appliesTo = (attribute, type) => !APPLIES_TO[attribute] || APPLIES_TO[attribute].has(type);

// Applies style attributes to the selection and remembers them for new elements.
export const styleSelected = (patch, { mergeKey } = {}) => {
  const selection = selectedElements();

  const updates = selection
    .map((el) => {
      const relevant = Object.fromEntries(Object.entries(patch).filter(([key]) => appliesTo(key, el.type)));
      return { id: el.id, patch: relevant };
    })
    .filter((u) => Object.keys(u.patch).length > 0);

  updateElements(updates, { mergeKey });

  const onlyStickies = selection.length > 0 && selection.every((el) => el.type === "sticky");
  const { fill, ...rest } = patch;
  const defaults = { ...rest };
  if (fill !== undefined) defaults[onlyStickies ? "stickyFill" : "fill"] = fill;
  useUiStore.getState().setStyle(defaults);
};
