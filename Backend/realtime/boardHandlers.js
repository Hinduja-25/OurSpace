import mongoose from "mongoose";
import { z } from "zod";
import Board from "../models/board.js";
import BoardVisit from "../models/boardVisit.js";
import { can } from "../shared/permissions.js";
import { LIMITS } from "../shared/elements.js";
import { getBoardRole } from "../middlewares/boardAccessMiddleware.js";
import { applyOperations, loadBoardElements } from "../services/operationService.js";
import { serializeBoard } from "../controllers/boardController.js";
import { AppError } from "../utils/AppError.js";
import { env } from "../config/env.js";
import { TokenBucket } from "./tokenBucket.js";
import { roomOf, addMember, removeMember, listMembers, getMember } from "./presence.js";
import { broadcastResult } from "./bridge.js";

// Socket.IO events for one connection. Every write is re-authorized against
// the role stored on the socket, which REST permission changes keep current.

const OPERATION_EVENTS = {
  "element:create": "create",
  "element:update": "update",
  "element:delete": "delete",
  "element:batch-create": "batch-create",
};

const coordinate = z.number().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate);

const moveSchema = z.object({
  moves: z
    .array(z.object({ id: z.string().min(1).max(LIMITS.maxIdLength), x: coordinate, y: coordinate }))
    .min(1)
    .max(200),
});

const cursorSchema = z.union([z.object({ x: coordinate, y: coordinate }), z.object({ hidden: z.literal(true) })]);

const failure = (op, code, message) => ({
  opId: typeof op?.opId === "string" ? op.opId : undefined,
  kind: typeof op?.kind === "string" ? op.kind : undefined,
  ok: false,
  error: { code, message },
});

const asAck = (ack) => (typeof ack === "function" ? ack : () => {});

export const registerBoardHandlers = (io, socket) => {
  const user = socket.data.user;
  const writes = new TokenBucket({ capacity: 300, refillPerSecond: 100 });
  const ephemeral = new TokenBucket({ capacity: 60, refillPerSecond: 40 });

  const sessionExpired = () => {
    if (socket.data.tokenExpiresAt && Date.now() >= socket.data.tokenExpiresAt) {
      socket.emit("session:expired");
      socket.disconnect(true);
      return true;
    }
    return false;
  };

  const leaveCurrentBoard = () => {
    const board = socket.data.board;
    if (!board) return;

    const room = roomOf(board.id);
    socket.leave(room);
    socket.data.board = null;

    const member = removeMember(board.id, socket.id);
    if (member) io.to(room).emit("collaborator:left", { socketId: socket.id, userId: member.userId, name: member.name });
    io.to(room).emit("presence:update", listMembers(board.id));
  };

  // Joins a board room and returns its current state.
  socket.on("board:join", async (payload, rawAck) => {
    const ack = asAck(rawAck);

    try {
      const boardId = payload?.boardId;
      if (typeof boardId !== "string" || !mongoose.isValidObjectId(boardId)) {
        return ack({ ok: false, error: { code: "BAD_REQUEST", message: "Invalid board ID" } });
      }

      const board = await Board.findById(boardId);
      if (!board) {
        return ack({ ok: false, error: { code: "NOT_FOUND", message: "Board not found" } });
      }

      const role = await getBoardRole(board, user.id);
      if (!role) {
        return ack({ ok: false, error: { code: "NO_ACCESS", message: "You do not have access to this board" } });
      }

      if (socket.data.board?.id !== boardId) leaveCurrentBoard();

      const room = roomOf(boardId);
      socket.join(room);
      socket.data.board = { id: boardId, role };
      addMember(boardId, { socketId: socket.id, userId: user.id, name: user.name, role });

      const [elements] = await Promise.all([
        loadBoardElements(board._id),
        board.populate("ownerId", "name"),
        BoardVisit.updateOne({ userId: user.id, boardId }, { $set: { visitedAt: new Date() } }, { upsert: true }),
      ]);

      ack({
        ok: true,
        board: serializeBoard(board, { role }),
        role,
        elements,
        collaborators: listMembers(boardId),
      });

      socket.to(room).emit("collaborator:joined", getMember(boardId, socket.id));
      io.to(room).emit("presence:update", listMembers(boardId));
    } catch (error) {
      console.error("board:join failed:", error);
      ack({ ok: false, error: { code: "SERVER_ERROR", message: "Could not join the board" } });
    }
  });

  socket.on("board:leave", () => leaveCurrentBoard());

  // Full state on demand, e.g. after a client detects it is out of sync.
  socket.on("board:sync", async (_payload, rawAck) => {
    const ack = asAck(rawAck);
    const board = socket.data.board;
    if (!board) return ack({ ok: false, error: { code: "NOT_JOINED", message: "Join a board first" } });

    try {
      ack({ ok: true, role: board.role, elements: await loadBoardElements(board.id) });
    } catch (error) {
      console.error("board:sync failed:", error);
      ack({ ok: false, error: { code: "SERVER_ERROR", message: "Could not load the board" } });
    }
  });

  // Element writes: one operation per event, acknowledged with its result.
  for (const [event, kind] of Object.entries(OPERATION_EVENTS)) {
    socket.on(event, async (op, rawAck) => {
      const ack = asAck(rawAck);
      const board = socket.data.board;

      if (sessionExpired()) return;
      if (!board) return ack(failure(op, "NOT_JOINED", "Join a board first"));
      if (!writes.take()) return ack(failure(op, "RATE_LIMITED", "Too many changes at once. Please slow down."));
      if (!can(board.role, "editElements")) {
        return ack(failure(op, "FORBIDDEN", "You do not have permission to edit this board"));
      }
      if (!op || typeof op !== "object" || op.kind !== kind) {
        return ack(failure(op, "INVALID", "Invalid operation"));
      }

      try {
        // Called synchronously so operations enter the board's lock in arrival order.
        const [result] = await applyOperations({ boardId: board.id, userId: user.id, role: board.role, ops: [op] });
        ack(result);
        broadcastResult(board.id, result, { exceptSocketId: socket.id, by: user.id });
      } catch (error) {
        if (error instanceof AppError && error.status === 403) {
          return ack(failure(op, "FORBIDDEN", error.message));
        }
        console.error(`${event} failed:`, error);
        ack(failure(op, "SERVER_ERROR", "The change could not be saved"));
      }
    });
  }

  // Live positions while dragging. Not persisted; the final position arrives
  // as an element:update when the drag ends.
  socket.on("element:move", (payload) => {
    const board = socket.data.board;
    if (!board || !can(board.role, "editElements") || !ephemeral.take()) return;

    const parsed = moveSchema.safeParse(payload);
    if (!parsed.success) return;

    socket.volatile.to(roomOf(board.id)).emit("element:move", { moves: parsed.data.moves, by: user.id });
  });

  // Live cursors. Not persisted.
  socket.on("cursor:move", (payload) => {
    const board = socket.data.board;
    if (!board || !ephemeral.take()) return;

    const parsed = cursorSchema.safeParse(payload);
    if (!parsed.success) return;

    socket.volatile.to(roomOf(board.id)).emit("cursor:move", {
      socketId: socket.id,
      userId: user.id,
      name: user.name,
      ...parsed.data,
    });
  });

  socket.on("disconnect", () => leaveCurrentBoard());

  if (!env.isTest) {
    socket.on("error", (error) => console.error("Socket error:", error.message));
  }
};
