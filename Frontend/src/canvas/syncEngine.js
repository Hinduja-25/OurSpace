import { OpQueue, entriesToOps } from "./opQueue.js";
import { createId } from "../lib/id.js";

const MAX_RETRY_DELAY_MS = 15_000;

const isRetryable = (error) => {
  const status = error?.response?.status;
  return !status || status >= 500 || status === 408 || status === 429;
};

/**
 * Sends local element changes to the server.
 *
 * - Changes are coalesced in an OpQueue and flushed after a short debounce.
 * - Only one batch is in flight at a time, so every update is built with the
 *   version confirmed by the previous batch.
 * - A batch that fails on the network is retried with the same opIds; the
 *   server de-duplicates them, so retries are never applied twice.
 *
 * Transport-agnostic: `send(ops)` resolves to the server's per-op results.
 */
export class SyncEngine {
  constructor({ send, versionOf, toWire, onResults, onFatal, onStateChange, debounceMs = 300 }) {
    this.send = send;
    this.versionOf = versionOf;
    this.toWire = toWire;
    this.onResults = onResults;
    this.onFatal = onFatal;
    this.onStateChange = onStateChange;
    this.debounceMs = debounceMs;

    this.queue = new OpQueue();
    this.batch = null;
    this.sending = false;
    this.timer = null;
    this.retryTimer = null;
    this.retryDelay = 1000;
    this.stopped = false;
    this.state = "saved";
  }

  create(element) {
    this.queue.create(element);
    this.schedule();
  }

  update(id, patch) {
    this.queue.update(id, patch);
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

  schedule(delay = this.debounceMs) {
    if (this.stopped) return;
    this.setState(this.retryTimer ? this.state : "saving");
    if (this.timer || this.sending || this.retryTimer) return;

    this.timer = setTimeout(() => {
      this.timer = null;
      this.flush();
    }, delay);
  }

  // Sends immediately, e.g. when the tab is hidden or the board is closed.
  flushNow() {
    clearTimeout(this.timer);
    this.timer = null;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
    return this.flush();
  }

  async flush() {
    if (this.sending) return;

    if (!this.batch) {
      if (this.queue.size === 0) {
        this.setState("saved");
        return;
      }

      const entries = this.queue.drain(200);
      this.batch = entriesToOps(entries, {
        createOpId: createId,
        toWire: this.toWire,
        versionOf: this.versionOf,
      });
    }

    this.sending = true;
    this.setState("saving");
    const batch = this.batch;

    try {
      const results = await this.send(batch);
      this.batch = null;
      this.retryDelay = 1000;
      this.onResults(results, batch);
    } catch (error) {
      this.sending = false;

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

    this.sending = false;

    if (this.queue.size > 0) {
      this.flush();
    } else {
      this.setState("saved");
    }
  }

  // Drops unsent changes (after a full resync from the server).
  discardPending() {
    this.queue.clear();
  }

  // Stops scheduling; whatever is pending is sent one last time.
  close() {
    const pending = this.hasPending() ? this.flushNow() : Promise.resolve();
    this.stopped = true;
    return pending;
  }
}
