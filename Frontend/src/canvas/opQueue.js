// Unsent element changes, coalesced per element so the server receives the
// fewest operations: a create followed by edits is sent as one create, many
// edits as one update, and a create deleted before sending is never sent.
//
// Updates remember the element version they were made against (baseVersion),
// so the server can tell when a collaborator changed the same field first.

export class OpQueue {
  constructor() {
    this.entries = new Map(); // elementId -> { kind, element?, patch?, baseVersion? }
  }

  get size() {
    return this.entries.size;
  }

  has(id) {
    return this.entries.has(id);
  }

  get(id) {
    return this.entries.get(id);
  }

  create(element) {
    const existing = this.entries.get(element.id);

    // Deleted on the server-bound queue, then restored (e.g. undo): the server
    // still has the element, so send the delete and a fresh create.
    if (existing?.kind === "delete") {
      this.entries.set(element.id, { kind: "recreate", element: { ...element } });
    } else {
      this.entries.set(element.id, { kind: "create", element: { ...element } });
    }
  }

  update(id, patch, baseVersion) {
    const existing = this.entries.get(id);

    if (!existing) {
      this.entries.set(id, { kind: "update", patch: { ...patch }, baseVersion });
    } else if (existing.kind === "create" || existing.kind === "recreate") {
      existing.element = { ...existing.element, ...patch };
    } else if (existing.kind === "update") {
      // Keeps the original base: the merged change was started from it.
      existing.patch = { ...existing.patch, ...patch };
    }
    // An update after a delete cannot happen locally; ignore it.
  }

  delete(id) {
    const existing = this.entries.get(id);

    if (existing?.kind === "create") {
      this.entries.delete(id); // never reached the server
    } else {
      this.entries.set(id, { kind: "delete" });
    }
  }

  // Forgets a pending change (e.g. a collaborator deleted the element).
  drop(id) {
    this.entries.delete(id);
  }

  /**
   * Called when the server confirmed one of this client's operations on an
   * element: a queued update made on top of that operation now builds on the
   * version the server assigned, so it does not conflict with itself.
   * `sentBase` is the confirmed operation's baseVersion (undefined for creates).
   */
  rebase(id, sentBase, confirmedVersion) {
    const entry = this.entries.get(id);
    if (entry?.kind !== "update") return;

    const knewSentBase = entry.baseVersion === undefined || sentBase === undefined || entry.baseVersion >= sentBase;
    if (knewSentBase && (entry.baseVersion ?? 0) < confirmedVersion) {
      entry.baseVersion = confirmedVersion;
    }
  }

  // Removes and returns up to maxOps operations' worth of entries.
  drain(maxOps = 200) {
    const drained = [];
    let ops = 0;

    for (const [id, entry] of this.entries) {
      const cost = entry.kind === "recreate" ? 2 : 1;
      if (ops + cost > maxOps && drained.length > 0) break;
      drained.push({ id, ...entry });
      ops += cost;
    }

    for (const { id } of drained) this.entries.delete(id);
    return drained;
  }

  clear() {
    this.entries.clear();
  }
}

/**
 * Turns drained entries into server operations. Several new elements are sent
 * as one batch-create (in the position of the first one).
 * versionOf(id) is the fallback base version for updates that have none.
 */
export const entriesToOps = (entries, { createOpId, toWire, versionOf }) => {
  const creates = entries.filter((entry) => entry.kind === "create");
  const batchCreates = creates.length > 1;
  let createsEmitted = false;

  return entries.flatMap((entry) => {
    switch (entry.kind) {
      case "create":
        if (!batchCreates) return [{ opId: createOpId(), kind: "create", element: toWire(entry.element) }];
        if (createsEmitted) return [];
        createsEmitted = true;
        return [{ opId: createOpId(), kind: "batch-create", elements: creates.map((c) => toWire(c.element)) }];
      case "recreate":
        return [
          { opId: createOpId(), kind: "delete", elementId: entry.id },
          { opId: createOpId(), kind: "create", element: toWire(entry.element) },
        ];
      case "update":
        return [
          {
            opId: createOpId(),
            kind: "update",
            elementId: entry.id,
            baseVersion: entry.baseVersion ?? versionOf(entry.id) ?? 1,
            patch: entry.patch,
          },
        ];
      case "delete":
        return [{ opId: createOpId(), kind: "delete", elementId: entry.id }];
      default:
        return [];
    }
  });
};

// Element IDs an operation touches.
export const opElementIds = (op) => {
  if (op.kind === "batch-create") return op.elements.map((el) => el.id);
  if (op.kind === "create") return [op.element.id];
  return [op.elementId];
};

/**
 * Folds pending changes into an overlay: id -> { kind: "put", element } |
 * { kind: "patch", patch } | { kind: "delete" }. Applying it on top of server
 * state shows what the board will look like once they are saved.
 */
export const addToOverlay = (overlay, id, change) => {
  const previous = overlay.get(id);

  if (change.kind === "patch" && previous?.kind === "put") {
    overlay.set(id, { kind: "put", element: { ...previous.element, ...change.patch } });
  } else if (change.kind === "patch" && previous?.kind === "patch") {
    overlay.set(id, { kind: "patch", patch: { ...previous.patch, ...change.patch } });
  } else if (change.kind === "patch" && previous?.kind === "delete") {
    // An update after a delete cannot happen; keep the delete.
  } else {
    overlay.set(id, change);
  }
};

export const overlayFromOps = (overlay, ops) => {
  for (const op of ops) {
    if (op.kind === "create") addToOverlay(overlay, op.element.id, { kind: "put", element: op.element });
    else if (op.kind === "batch-create") {
      for (const el of op.elements) addToOverlay(overlay, el.id, { kind: "put", element: el });
    } else if (op.kind === "update") addToOverlay(overlay, op.elementId, { kind: "patch", patch: op.patch });
    else if (op.kind === "delete") addToOverlay(overlay, op.elementId, { kind: "delete" });
  }
  return overlay;
};

export const overlayFromEntry = (overlay, id, entry) => {
  if (!entry) return overlay;
  if (entry.kind === "create" || entry.kind === "recreate") addToOverlay(overlay, id, { kind: "put", element: entry.element });
  else if (entry.kind === "update") addToOverlay(overlay, id, { kind: "patch", patch: entry.patch });
  else if (entry.kind === "delete") addToOverlay(overlay, id, { kind: "delete" });
  return overlay;
};

// Applies an overlay to a list of server elements.
export const applyOverlay = (elements, overlay) => {
  const byId = new Map(elements.map((el) => [el.id, el]));

  for (const [id, change] of overlay) {
    if (change.kind === "delete") byId.delete(id);
    else if (change.kind === "put") byId.set(id, { ...byId.get(id), ...change.element });
    else if (byId.has(id)) byId.set(id, { ...byId.get(id), ...change.patch });
  }

  return [...byId.values()];
};
