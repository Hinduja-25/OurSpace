// Unsent element changes, coalesced per element so the server receives the
// fewest operations: a create followed by edits is sent as one create, many
// edits as one update, and a create deleted before sending is never sent.

export class OpQueue {
  constructor() {
    this.entries = new Map(); // elementId -> { kind, element?, patch? }
  }

  get size() {
    return this.entries.size;
  }

  has(id) {
    return this.entries.has(id);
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

  update(id, patch) {
    const existing = this.entries.get(id);

    if (!existing) {
      this.entries.set(id, { kind: "update", patch: { ...patch } });
    } else if (existing.kind === "create" || existing.kind === "recreate") {
      existing.element = { ...existing.element, ...patch };
    } else if (existing.kind === "update") {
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

// Turns drained entries into server operations.
// versionOf(id) returns the element version this client last confirmed.
export const entriesToOps = (entries, { createOpId, toWire, versionOf }) =>
  entries.flatMap((entry) => {
    switch (entry.kind) {
      case "create":
        return [{ opId: createOpId(), kind: "create", element: toWire(entry.element) }];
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
            baseVersion: versionOf(entry.id) ?? 1,
            patch: entry.patch,
          },
        ];
      case "delete":
        return [{ opId: createOpId(), kind: "delete", elementId: entry.id }];
      default:
        return [];
    }
  });
