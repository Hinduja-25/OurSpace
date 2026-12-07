import { io } from "socket.io-client";
import { can } from "@shared/permissions.js";
import { useBoardStore } from "../stores/boardStore.js";
import { useUiStore } from "../stores/uiStore.js";
import { useAuthStore } from "../stores/authStore.js";
import { usePresenceStore } from "../stores/presenceStore.js";
import { toast } from "../stores/toastStore.js";
import { throttle } from "../lib/throttle.js";
import { applyOverlay } from "../canvas/opQueue.js";
import { discardAiPreview } from "../canvas/ai.js";
import {
  startSession,
  endSession,
  pauseSync,
  resumeSync,
  pendingOverlay,
  dropPending,
  discardLocalChanges,
  hasUnsavedChanges,
  resync,
} from "../canvas/commands.js";

// The live connection for the open board: joins the board's room, sends this
// user's changes, and applies everyone else's.

const ACK_TIMEOUT_MS = 15_000;
const CURSOR_INTERVAL_MS = 40;
const MOVE_INTERVAL_MS = 50;
const MAX_OPS_PER_BATCH = 100;

// Results that mean "try again later"; ops already applied are de-duplicated.
const RETRY_CODES = new Set(["RATE_LIMITED", "NOT_JOINED", "SERVER_ERROR"]);
const SESSION_CODES = new Set(["SESSION_EXPIRED", "INVALID_TOKEN", "UNAUTHORIZED"]);

// Same origin by default (the Vite dev server proxies /socket.io). If the API
// lives on another origin, connect there.
const socketUrl = () => {
  const apiUrl = import.meta.env.VITE_API_URL;
  return apiUrl && /^https?:\/\//.test(apiUrl) ? new URL(apiUrl).origin : undefined;
};

const board = () => useBoardStore.getState();
const presence = () => usePresenceStore.getState();

const retryable = (message) => Object.assign(new Error(message), { retryable: true });

let current = null;

const isCurrent = (socket) => current?.socket === socket;

// ---------------------------------------------------------------------------
// Applying server state

// Shows the server's state with this user's unsaved changes on top.
const reconcile = ({ board: info, role, elements }) => {
  const store = board();
  const couldEdit = can(store.role, "editElements");
  const canEditNow = can(role, "editElements");

  if (!canEditNow) discardLocalChanges();

  const merged = canEditNow ? applyOverlay(elements, pendingOverlay()) : elements;
  const ids = new Set(merged.map((el) => el.id));
  const selected = store.selectedIds.filter((id) => ids.has(id));

  store.load({ board: info, role, elements: merged });
  store.setSelection(selected);
  current.previewed.clear();

  if (couldEdit && !canEditNow) leaveEditMode();
};

const leaveEditMode = () => {
  const ui = useUiStore.getState();
  ui.setTool("select");
  ui.setEditingId(null);
  ui.setTemplatesOpen(false);
  // A pending AI proposal can no longer be applied.
  discardAiPreview();
};

// A collaborator's created or updated elements.
const applyRemoteElements = (elements, { correction = false } = {}) => {
  const store = board();
  const puts = [];

  for (const remote of elements) {
    const pending = pendingOverlay(remote.id).get(remote.id);
    const local = store.elements[remote.id];
    const wasPreviewed = current.previewed.delete(remote.id);

    // This user's own unsaved create or delete wins until the server answers.
    if (pending?.kind === "put" || pending?.kind === "delete") continue;

    if (local && !wasPreviewed) {
      const stale = correction ? remote.version < (local.version ?? 0) : remote.version <= (local.version ?? 0);
      if (stale) continue;
    }

    let next = pending?.kind === "patch" ? { ...remote, ...pending.patch } : remote;

    // Keep an element this user is dragging under the pointer.
    if (local && current.dragging.has(remote.id)) next = { ...next, x: local.x, y: local.y };
    puts.push(next);
  }

  store.putElements(puts);
};

const applyRemoteDelete = (id) => {
  const pending = pendingOverlay(id).get(id);
  if (pending?.kind === "put") return; // restored locally; the pending create recreates it

  dropPending(id);
  board().removeElements([id]);
  current.previewed.delete(id);
  if (useUiStore.getState().editingId === id) useUiStore.getState().setEditingId(null);
};

// Live positions while a collaborator drags.
const applyRemoteMoves = (moves) => {
  const { elements } = board();
  const overlay = hasUnsavedChanges() ? pendingOverlay() : null;
  const updates = [];

  for (const { id, x, y } of moves) {
    if (!elements[id] || current.dragging.has(id) || overlay?.has(id)) continue;
    updates.push({ id, patch: { x, y } });
    current.previewed.add(id);
  }

  if (updates.length > 0) board().patchElements(updates);
};

const applyRoleChange = (role) => {
  const previous = board().role;
  if (role === previous) return;

  if (role === null) {
    discardLocalChanges();
    leaveEditMode();
    board().setRole(null);
    return;
  }

  board().setRole(role);
  board().setBoard({ role });

  if (can(previous, "editElements") && !can(role, "editElements")) {
    discardLocalChanges();
    leaveEditMode();
    toast.info("The owner changed your access to view only.");
    resync();
  } else if (!can(previous, "editElements") && can(role, "editElements")) {
    toast.success("You can now edit this board.");
  }
};

const expireSession = (code) => {
  const auth = useAuthStore.getState();
  if (auth.status !== "authenticated") return;
  auth.clearSession();
  toast.error(code === "SESSION_EXPIRED" ? "Your session expired. Please log in again." : "Please log in again to continue.");
};

// ---------------------------------------------------------------------------
// Connection

const join = async (socket, boardId) => {
  let response;
  try {
    response = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck("board:join", { boardId });
  } catch {
    response = null;
  }

  if (!isCurrent(socket) || !socket.connected) return;

  if (response?.ok) {
    reconcile(response);
    presence().setCollaborators(response.collaborators);
    presence().setConnection("connected");
    resumeSync();
    return;
  }

  const code = response?.error?.code;

  if (code === "NO_ACCESS") {
    applyRoleChange(null);
  } else if (code === "NOT_FOUND" || code === "BAD_REQUEST") {
    discardLocalChanges();
    board().setBoard({ deleted: true });
  } else {
    // Timed out or a server error: try again shortly.
    setTimeout(() => {
      if (isCurrent(socket) && socket.connected) join(socket, boardId);
    }, 3000);
  }
};

const createSend = (socket) => async (ops) => {
  if (!socket.connected) throw retryable("Not connected");

  const results = await Promise.all(
    ops.map((op) => socket.timeout(ACK_TIMEOUT_MS).emitWithAck(`element:${op.kind}`, op))
  );

  if (results.some((result) => RETRY_CODES.has(result?.error?.code))) {
    throw retryable("The server asked to retry");
  }
  return results;
};

const registerHandlers = (socket, { boardId, userId }) => {
  const on = (event, handler) =>
    socket.on(event, (...args) => {
      if (isCurrent(socket)) handler(...args);
    });

  on("connect", () => {
    presence().setSelfSocketId(socket.id);
    join(socket, boardId);
  });

  on("disconnect", (reason) => {
    pauseSync();
    presence().setConnection("reconnecting");
    presence().clearCursors();
    current.previewed.clear();

    // The server closed the connection without ending the session; reconnect.
    if (reason === "io server disconnect" && useAuthStore.getState().status === "authenticated") {
      setTimeout(() => isCurrent(socket) && socket.connect(), 1000);
    }
  });

  on("connect_error", (error) => {
    const code = error?.data?.code;
    if (SESSION_CODES.has(code)) {
      socket.disconnect();
      expireSession(code);
    }
    // Otherwise Socket.IO keeps retrying with backoff.
  });

  on("session:expired", () => {
    socket.disconnect();
    expireSession("SESSION_EXPIRED");
  });

  on("element:create", ({ element }) => applyRemoteElements([element]));
  on("element:batch-create", ({ elements }) => applyRemoteElements(elements));
  on("element:update", ({ element, correction }) => applyRemoteElements([element], { correction }));
  on("element:delete", ({ elementId }) => applyRemoteDelete(elementId));
  on("element:move", ({ moves }) => applyRemoteMoves(moves));

  on("cursor:move", (cursor) => presence().moveCursor(cursor));
  on("presence:update", (collaborators) => presence().setCollaborators(collaborators));

  on("collaborator:joined", ({ userId: joinedId, name }) => {
    const alreadyHere = presence().collaborators.some((c) => c.userId === joinedId);
    if (joinedId !== userId && !alreadyHere) toast.info(`${name} joined the board`);
  });

  on("collaborator:left", ({ socketId, userId: leftId, name }) => {
    presence().removeCursor(socketId);
    const stillHere = presence().collaborators.some((c) => c.userId === leftId && c.socketId !== socketId);
    if (leftId !== userId && !stillHere) toast.info(`${name} left the board`);
  });

  on("permission:update", ({ role }) => applyRoleChange(role));
  on("board:update", (patch) => board().setBoard(patch));
  on("board:deleted", () => {
    discardLocalChanges();
    board().setBoard({ deleted: true });
  });
};

/**
 * Starts editing a board whose state is already in the board store: sets up
 * the sync session (held until the room is joined) and connects.
 * Returns a function that closes everything.
 */
export const openBoard = ({ boardId, userId }) => {
  const socket = io(socketUrl(), { withCredentials: true, autoConnect: false });

  const emitCursor = throttle((payload) => {
    if (socket.connected) socket.volatile.emit("cursor:move", payload);
  }, CURSOR_INTERVAL_MS);

  const emitMoves = throttle((moves) => {
    if (socket.connected) socket.volatile.emit("element:move", { moves });
  }, MOVE_INTERVAL_MS);

  current = { socket, boardId, previewed: new Set(), dragging: new Set(), emitCursor, emitMoves };

  usePresenceStore.getState().reset();
  startSession({ boardId, userId, send: createSend(socket), paused: true, maxBatch: MAX_OPS_PER_BATCH });
  registerHandlers(socket, { boardId, userId });
  socket.connect();

  return () => {
    if (current?.socket === socket) current = null;
    emitCursor.cancel();
    emitMoves.cancel();

    // Sends anything unsaved before disconnecting (the session ends now, so a
    // newly opened board is never affected).
    endSession().finally(() => socket.disconnect());
    usePresenceStore.getState().reset();
  };
};

// ---------------------------------------------------------------------------
// Ephemeral updates (not saved)

const round = (value) => Math.round(value * 10) / 10;

export const sendCursor = (point) => {
  current?.emitCursor({ x: round(point.x), y: round(point.y) });
};

export const hideCursor = () => {
  if (!current) return;
  current.emitCursor({ hidden: true });
  current.emitCursor.flush();
};

// Positions of elements this user is dragging: [{ id, x, y }].
export const sendMoves = (moves) => {
  if (!current || !can(board().role, "editElements") || moves.length === 0) return;
  for (const { id } of moves) current.dragging.add(id);
  current.emitMoves(moves.slice(0, 200));
};

// The drag ended: send the final positions now (the saved update follows).
export const finishMoves = (moves) => {
  if (!current) return;
  if (moves.length > 0 && can(board().role, "editElements")) {
    current.emitMoves(moves.slice(0, 200));
    current.emitMoves.flush();
  }
  current.dragging.clear();
};
