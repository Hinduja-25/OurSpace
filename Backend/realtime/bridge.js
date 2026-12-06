import { roomOf, listMembers, removeMember, updateMember, clearBoard } from "./presence.js";

// Lets REST controllers notify connected clients without depending on the
// Socket.IO setup. Every function is a no-op until initRealtime() has run
// (e.g. in REST-only tests).
//
// Uses fetchSockets()/room broadcasts, which also work across instances once
// a Redis adapter is added.

let io = null;

export const setIo = (server) => {
  io = server;
};

// Sends the outcome of an applied operation to everyone in the room
// (optionally excluding the socket that made it).
export const broadcastResult = (boardId, result, { exceptSocketId, by } = {}) => {
  if (!io) return;

  let target = io.to(roomOf(boardId));
  if (exceptSocketId) target = target.except(exceptSocketId);

  if (result.ok) {
    if (result.duplicate) return;
    if (result.kind === "create" || result.kind === "update") {
      target.emit(`element:${result.kind}`, { element: result.element, by });
    } else if (result.kind === "batch-create") {
      target.emit("element:batch-create", { elements: result.elements, by });
    } else if (result.kind === "delete") {
      target.emit("element:delete", { elementId: result.elementId, by });
    }
    return;
  }

  // A rejected change may have been previewed by others while dragging;
  // send the authoritative state so their screens settle on it.
  if (result.current) {
    target.emit("element:update", { element: result.current, by: null, correction: true });
  } else if (result.error?.code === "NOT_FOUND" && result.elementId) {
    target.emit("element:delete", { elementId: result.elementId, by: null });
  }
};

export const broadcastResults = (boardId, results, options) => {
  for (const result of results) broadcastResult(boardId, result, options);
};

const emitPresence = (boardId) => {
  io.to(roomOf(boardId)).emit("presence:update", listMembers(boardId));
};

// A user's role changed (role is "editor" | "viewer") or their access was
// removed (role is null). Connected sockets update immediately.
export const updateMemberAccess = async (boardId, userId, role) => {
  if (!io) return;
  const room = roomOf(boardId);
  const sockets = await io.in(room).fetchSockets();

  for (const socket of sockets) {
    if (socket.data.user?.id !== userId) continue;

    if (role === null) {
      socket.emit("permission:update", { boardId, role: null });
      socket.leave(room);
      socket.data.board = null;
      const member = removeMember(boardId, socket.id);
      if (member) io.to(room).emit("collaborator:left", member);
    } else {
      if (socket.data.board) socket.data.board.role = role;
      updateMember(boardId, socket.id, { role });
      socket.emit("permission:update", { boardId, role });
    }
  }

  emitPresence(boardId);
};

export const boardUpdated = (boardId, patch) => {
  io?.to(roomOf(boardId)).emit("board:update", patch);
};

export const boardDeleted = async (boardId) => {
  if (!io) return;
  const room = roomOf(boardId);
  io.to(room).emit("board:deleted", { boardId });

  const sockets = await io.in(room).fetchSockets();
  for (const socket of sockets) {
    socket.data.board = null;
    socket.leave(room);
  }
  clearBoard(boardId);
};
