import Board from "../models/board.js";
import BoardMember from "../models/boardMember.js";
import BoardVisit from "../models/boardVisit.js";
import Element from "../models/element.js";
import Invite from "../models/invite.js";
import BoardInvitation from "../models/boardInvitation.js";
import AccessRequest from "../models/accessRequest.js";
import { prepareBoardDeleted } from "../services/notifications/boardEvents.js";
import { applyOperations, loadBoardElements, opCache } from "../services/operationService.js";
import { escapeRegex } from "../utils/strings.js";
import { broadcastResults, boardDeleted, boardUpdated } from "../realtime/bridge.js";

const LIST_LIMIT = 200;

export const serializeBoard = (board, extra = {}) => {
  const owner = board.ownerId;
  const ownerIsPopulated = owner && typeof owner === "object" && "name" in owner;

  return {
    id: board._id.toString(),
    title: board.title,
    background: board.background,
    owner: ownerIsPopulated
      ? { id: owner._id.toString(), name: owner.name }
      : { id: owner.toString() },
    createdAt: board.createdAt,
    updatedAt: board.updatedAt,
    lastActivityAt: board.lastActivityAt,
    ...extra,
  };
};

// GET /api/boards?search=&filter=all|owned|shared|recent
export const listBoards = async (req, res) => {
  const { search, filter } = req.valid.query;
  const userId = req.user.id;

  const [memberships, visits] = await Promise.all([
    BoardMember.find({ userId }).select("boardId role").lean(),
    BoardVisit.find({ userId }).sort({ visitedAt: -1 }).limit(LIST_LIMIT).lean(),
  ]);

  const roleByBoard = new Map(memberships.map((m) => [m.boardId.toString(), m.role]));
  const visitByBoard = new Map(visits.map((v) => [v.boardId.toString(), v.visitedAt]));
  const sharedIds = memberships.map((m) => m.boardId);

  const accessible = { $or: [{ ownerId: userId }, { _id: { $in: sharedIds } }] };

  const scopes = {
    all: accessible,
    owned: { ownerId: userId },
    shared: { _id: { $in: sharedIds } },
    // Visits can outlive access (member removed), so intersect with access.
    recent: { $and: [accessible, { _id: { $in: visits.map((v) => v.boardId) } }] },
  };

  const query = { ...scopes[filter] };

  if (search) {
    query.title = { $regex: escapeRegex(search), $options: "i" };
  }

  const boards = await Board.find(query)
    .populate("ownerId", "name")
    .sort({ updatedAt: -1 })
    .limit(LIST_LIMIT)
    .lean();

  let result = boards.map((board) => {
    const id = board._id.toString();
    return serializeBoard(board, {
      role: board.ownerId._id.toString() === userId ? "owner" : roleByBoard.get(id),
      lastVisitedAt: visitByBoard.get(id) ?? null,
    });
  });

  if (filter === "recent") {
    result = result.sort((a, b) => b.lastVisitedAt - a.lastVisitedAt).slice(0, 20);
  }

  res.status(200).json({ success: true, count: result.length, boards: result });
};

// POST /api/boards
export const createBoard = async (req, res) => {
  const board = await Board.create({
    title: req.body.title || "Untitled Board",
    ownerId: req.user.id,
  });

  res.status(201).json({
    success: true,
    message: "Board created successfully",
    board: serializeBoard(board, { role: "owner" }),
    role: "owner",
  });
};

// GET /api/boards/:id — board, the caller's role and all elements.
export const getBoard = async (req, res) => {
  const board = req.board;

  const [elements] = await Promise.all([
    loadBoardElements(board._id),
    BoardVisit.updateOne(
      { userId: req.user.id, boardId: board._id },
      { $set: { visitedAt: new Date() } },
      { upsert: true }
    ),
    board.populate("ownerId", "name"),
  ]);

  res.status(200).json({
    success: true,
    board: serializeBoard(board, { role: req.boardRole }),
    role: req.boardRole,
    elements,
  });
};

// PATCH /api/boards/:id — rename (owner only).
export const renameBoard = async (req, res) => {
  const board = req.board;
  board.title = req.body.title;
  await board.save();
  boardUpdated(board._id.toString(), { title: board.title });

  res.status(200).json({
    success: true,
    message: "Board renamed",
    board: serializeBoard(board, { role: req.boardRole }),
  });
};

// DELETE /api/boards/:id — owner only; removes everything that belongs to the board.
export const deleteBoard = async (req, res) => {
  const boardId = req.board._id;

  // Collaborators are collected before their memberships are deleted.
  const notifyDeleted = await prepareBoardDeleted({ board: req.board, actor: req.user });

  await Promise.all([
    Element.deleteMany({ boardId }),
    BoardMember.deleteMany({ boardId }),
    Invite.deleteMany({ boardId }),
    BoardInvitation.deleteMany({ boardId }),
    AccessRequest.deleteMany({ boardId }),
    BoardVisit.deleteMany({ boardId }),
  ]);
  await req.board.deleteOne();
  opCache.clearBoard(boardId.toString());
  await boardDeleted(boardId.toString());
  await notifyDeleted();

  res.status(200).json({ success: true, message: "Board deleted successfully" });
};

// POST /api/boards/:id/operations — apply element operations (owner, editor).
export const applyBoardOperations = async (req, res) => {
  const results = await applyOperations({
    boardId: req.board._id,
    userId: req.user.id,
    role: req.boardRole,
    ops: req.body.ops,
  });

  // Clients connected to the board see changes made through the REST API too.
  broadcastResults(req.board._id.toString(), results, { by: req.user.id });

  res.status(200).json({ success: true, results });
};
