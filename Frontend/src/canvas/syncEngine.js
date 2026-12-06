import { OpQueue, entriesToOps, opElementIds, overlayFromOps, overlayFromEntry } from "./opQueue.js";
import { createId } from "../lib/id.js";

const MAX_RETRY_DELAY_MS = 15_000;

// Network failures, timeouts, server errors and rate limits are retried with
// the same opIds; anything else (a 4xx response) is final.
const isRetryable = (error) => {
  if (error?.retryable) return true;
  const status = error?.response?.status;
  return !status || status >= 500 || status === 408 || status === 429;
};

/**
 * Sends local element changes to the server.
 *
 * - Changes are coalesced in an OpQueue and flushed after a short debounce.
 * - Only one batch is in flight at a time.
 * - A batch that fails on the network is retried with the same opIds; the
 *   server de-duplicates them, so retries are never applied twice.
 * - While paused (disconnected), changes keep queueing and are sent on resume.
 *
 * Transport-agnostic: `send(ops)` resolves to the server's per-op results.
 */
export class SyncEngine {
  constructor({
    send,
    versionOf,
    toWire,
    onResults,
    onFatal,
    onStateChange,
    debounceMs = 300,
    maxBatch = 200,
    paused = false,
  }) {
    this.send = send;
    this.versionOf = versionOf;
    this.toWire = toWire;
    this.onResults = onResults;
    this.onFatal = onFatal;
    this.onStateChange = onStateChange;
    this.debounceMs = debounceMs;
    this.maxBatch = maxBatch;

    this.queue = new OpQueue();
    this.batch = null;
    this.sending = false;
    this.timer = null;
    this.retryTimer = null;
    this.retryDelay = 1000;
    this.stopped = false;
    this.paused = paused;
    this.generation = 0;
    this.state = paused ? "offline" : "saved";
  }

  create(element) {
    this.queue.create(element);
    this.schedule();
  }

  update(id, patch) {
    this.queue.update(id, patch, this.versionOf(id));
    this.schedule();
  }

  remove(id) {
    this.queue.delete(id);
    this.schedule();
  }

  hasPending() {
    return this.queue.size > 0 || this.batch !== null || this.sending;
  }

  setState(state) {
    if (this.state === state) return;
    this.state = state;
    this.onStateChange?.(state);
  }

  clearTimers() {
    clearTimeout(this.timer);
    this.timer = null;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  schedule(delay = this.debounceMs) {
    if (this.stopped) return;
    if (this.paused) {
      this.setState("offline");
      return;
    }

    this.setState(this.retryTimer ? this.state : "saving");
    if (this.timer || this.sending || this.retryTimer) return;

    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, delay);
  }

  // Stops sending (e.g. the connection dropped). Changes keep queueing.
  pause() {
    this.paused = true;
    this.clearTimers();
    this.setState("offline");
  }

  // Sends everything pending straight away (e.g. after reconnecting).
  resume() {
    this.paused = false;
    this.retryDelay = 1000;
    if (this.hasPending()) this.flushNow();
    else this.setState("saved");
  }

  // Sends immediately, e.g. when the tab is hidden or the board is closed.
  flushNow() {
    this.clearTimers();
    return this.flush();
  }

  async flush() {
    if (this.sending || this.paused) return;

    if (!this.batch) {
      if (this.queue.size === 0) {
        this.setState("saved");
        return;
      }

      const entries = this.queue.drain(this.maxBatch);
      this.batch = entriesToOps(entries, {
        createOpId: createId,
        toWire: this.toWire,
        versionOf: this.versionOf,
      });
    }

    this.sending = true;
    this.setState("saving");
    const batch = this.batch;
    const generation = this.generation;

    try {
      const results = await this.send(batch);
      this.sending = false;

      if (generation === this.generation) {
        this.batch = null;
        this.retryDelay = 1000;
        this.rebaseQueue(batch, results);
        this.onResults(results, batch);
      }
    } catch (error) {
      this.sending = false;

      if (generation === this.generation) {
        if (this.paused) {
          // Kept as is; resume() resends it with the same opIds.
          this.setState("offline");
          return;
        }

        if (isRetryable(error) && !this.stopped) {
          const offline = typeof navigator !== "undefined" && navigator.onLine === false;
          this.setState(offline ? "offline" : "retrying");
          this.retryTimer = setTimeout(() => {
            this.retryTimer = null;
            this.flush();
          }, this.retryDelay);
          this.retryDelay = Math.min(this.retryDelay * 2, MAX_RETRY_DELAY_MS);
          return;
        }

        this.batch = null;
        this.onFatal(error, batch);
      }
    }

    if (this.paused) return;
    if (this.queue.size > 0 || this.batch) {
      this.flush();
    } else {
      this.setState("saved");
    }
  }

  // Queued updates made after a confirmed operation build on its new version.
  rebaseQueue(ops, results) {
    const resultsById = new Map(results.map((r) => [r.opId, r]));

    for (const op of ops) {
      const result = resultsById.get(op.opId);
      if (!result?.ok) continue;

      const confirmed = result.elements ?? (result.element ? [result.element] : []);
      for (const element of confirmed) {
        this.queue.rebase(element.id, op.baseVersion, element.version);
      }
    }
  }

  /**
   * Local changes the server has not confirmed yet, as an overlay
   * (see opQueue.addToOverlay). With an id, only that element's changes.
   */
  pendingOverlay(id) {
    const overlay = new Map();
    const ops = this.batch ?? [];

    if (id === undefined) {
      overlayFromOps(overlay, ops);
      for (const [entryId, entry] of this.queue.entries) overlayFromEntry(overlay, entryId, entry);
      return overlay;
    }

    overlayFromOps(
      overlay,
      ops.filter((op) => opElementIds(op).includes(id))
    );
    overlayFromEntry(overlay, id, this.queue.get(id));
    return overlay;
  }

  // Forgets a queued change to one element (a collaborator deleted it).
  dropPending(id) {
    this.queue.drop(id);
  }

  // Drops unsent and in-flight changes (after a full resync or losing edit
  // access). Results of an in-flight batch are ignored when they arrive.
  discardPending() {
    this.generation += 1;
    this.queue.clear();
    this.batch = null;
    this.clearTimers();
    this.retryDelay = 1000;
    if (!this.paused) this.setState("saved");
  }

  // Stops scheduling; whatever is pending is sent one last time.
  close() {
    const pending = this.hasPending() ? this.flushNow() : Promise.resolve();
    this.stopped = true;
    return pending;
  }
}
