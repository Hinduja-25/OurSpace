import mongoose from "mongoose";
import Board from "../models/board.js";
import BoardMember from "../models/boardMember.js";
import { can } from "../shared/permissions.js";
import { AppError, badRequest, notFound } from "../utils/AppError.js";

// Resolves a user's role on a board: "owner", "editor", "viewer" or null.
// Also used by the Socket.IO layer, so REST and sockets share one rule.
export const getBoardRole = async (board, userId) => {
  if (board.ownerId.toString() === userId.toString()) {
    return "owner";
  }

  const membership = await BoardMember.findOne({
    boardId: board._id,
    userId,
  })
    .select("role")
    .lean();

  return membership?.role ?? null;
};

// Loads the board in :id, checks the user's role and sets req.board and req.boardRole.
const loadBoardAccess = (isAllowed) => async (req, _res, next) => {
  const boardId = req.params.boardId || req.params.id;

  if (!mongoose.isValidObjectId(boardId)) {
    throw badRequest("Invalid board ID");
  }

  const board = await Board.findById(boardId);

  if (!board) {
    throw notFound("Board not found");
  }

  const role = await getBoardRole(board, req.user.id);

  if (!role) {
    throw new AppError(403, "You do not have access to this board", "NO_ACCESS");
  }

  if (!isAllowed(role)) {
    throw new AppError(403, "You do not have permission to perform this action", "FORBIDDEN");
  }

  req.board = board;
  req.boardRole = role;

  next();
};

// Allows only the listed roles, e.g. requireBoardRole("owner", "editor").
export const requireBoardRole = (...allowedRoles) =>
  loadBoardAccess((role) => allowedRoles.includes(role));

// Allows the roles that hold a permission from Backend/shared/permissions.js,
// e.g. requireBoardPermission("rename").
export const requireBoardPermission = (action) => loadBoardAccess((role) => can(role, action));
