import { valuesEqual } from "./elementUtils.js";

// Collaboration-aware undo/redo.
//
// Each user keeps a history of only their own changes. An entry is a list of
// changes:
//   create: { id, before: null, after: element }
//   delete: { id, before: element, after: null }
//   update: { id, before: { field: old }, after: { field: new } }
//
// Undo reverts a field only if it still holds the value this user set. If a
// collaborator changed it since, that field is skipped, so one user never
// silently undoes someone else's edit.

const MERGE_WINDOW_MS = 1000;

export class History {
  constructor({ limit = 200, now = () => Date.now() } = {}) {
    this.limit = limit;
    this.now = now;
    this.undoStack = [];
    this.redoStack = [];
  }

  get canUndo() {
    return this.undoStack.length > 0;
  }

  get canRedo() {
    return this.redoStack.length > 0;
  }

  // mergeKey lets rapid repeated edits (slider drags, nudges) become one entry.
  record(changes, { mergeKey } = {}) {
    if (changes.length === 0) return;

    const time = this.now();
    const top = this.undoStack[this.undoStack.length - 1];

    if (mergeKey && top?.mergeKey === mergeKey && time - top.time < MERGE_WINDOW_MS) {
      mergeInto(top, changes);
      top.time = time;
    } else {
      this.undoStack.push({ changes, mergeKey, time });
      if (this.undoStack.length > this.limit) this.undoStack.shift();
    }

    this.redoStack = [];
  }

  takeUndo() {
    const entry = this.undoStack.pop();
    if (entry) this.redoStack.push(entry);
    return entry;
  }

  takeRedo() {
    const entry = this.redoStack.pop();
    if (entry) this.undoStack.push(entry);
    return entry;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
  }
}

const mergeInto = (entry, changes) => {
  for (const change of changes) {
    const existing = entry.changes.find((c) => c.id === change.id);

    if (!existing) {
      entry.changes.push(change);
      continue;
    }

    if (existing.before && existing.after && change.before && change.after) {
      // Both updates: keep the oldest "before" for each field, the newest "after".
      for (const [field, value] of Object.entries(change.before)) {
        if (!(field in existing.before)) existing.before[field] = value;
      }
      Object.assign(existing.after, change.after);
    } else {
      entry.changes.push(change);
    }
  }
};

/**
 * Works out what undo ("undo") or redo ("redo") of an entry should do to the
 * current elements. Pure: returns { creates, updates, deletes, skipped }.
 */
export const planHistoryApply = (entry, direction, elements) => {
  const isUndo = direction === "undo";
  const changes = isUndo ? [...entry.changes].reverse() : entry.changes;
  const plan = { creates: [], updates: [], deletes: [], skipped: 0 };

  for (const change of changes) {
    const from = isUndo ? change.after : change.before;
    const to = isUndo ? change.before : change.after;
    const current = elements[change.id];

    if (to === null) {
      // Remove an element this user created (or re-delete on redo).
      if (current) plan.deletes.push(change.id);
      continue;
    }

    if (from === null) {
      // Restore an element this user deleted.
      if (!current) plan.creates.push(to);
      else plan.skipped += 1;
      continue;
    }

    if (!current) {
      // Someone else deleted it; nothing to revert.
      plan.skipped += 1;
      continue;
    }

    const patch = {};
    for (const [field, value] of Object.entries(to)) {
      if (valuesEqual(current[field], from[field])) {
        patch[field] = value;
      } else {
        plan.skipped += 1;
      }
    }

    if (Object.keys(patch).length > 0) plan.updates.push({ id: change.id, patch });
  }

  return plan;
};
