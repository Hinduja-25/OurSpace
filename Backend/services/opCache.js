// Remembers the result of recently applied operations so a retried or replayed
// operation (same opId) is acknowledged again instead of being applied twice.
// In-memory and per board, which suits a single backend instance. A Redis-backed
// implementation with the same get/set interface can replace it when scaling out.

export class OpCache {
  constructor({ ttlMs = 10 * 60 * 1000, maxPerBoard = 5000, now = () => Date.now() } = {}) {
    this.ttlMs = ttlMs;
    this.maxPerBoard = maxPerBoard;
    this.now = now;
    this.boards = new Map();
  }

  get(boardId, opId) {
    const entries = this.boards.get(boardId);
    const entry = entries?.get(opId);

    if (!entry) return undefined;

    if (entry.expiresAt <= this.now()) {
      entries.delete(opId);
      return undefined;
    }

    return entry.result;
  }

  set(boardId, opId, result) {
    let entries = this.boards.get(boardId);

    if (!entries) {
      entries = new Map();
      this.boards.set(boardId, entries);
    }

    entries.delete(opId);
    entries.set(opId, { result, expiresAt: this.now() + this.ttlMs });

    // Maps iterate in insertion order, so the first key is the oldest.
    while (entries.size > this.maxPerBoard) {
      entries.delete(entries.keys().next().value);
    }
  }

  clearBoard(boardId) {
    this.boards.delete(boardId);
  }
}
