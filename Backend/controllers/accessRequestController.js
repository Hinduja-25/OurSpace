import mongoose from "mongoose";
import Board from "../models/board.js";
import AccessRequest, { serializeAccessRequest } from "../models/accessRequest.js";
import BoardInvitation from "../models/boardInvitation.js";
import User from "../models/user.js";
import { AppError, badRequest, notFound } from "../utils/AppError.js";
import { idString } from "../utils/ids.js";
import { grantMembership, roleOnBoard } from "../services/membershipService.js";
import { ACTION_KINDS } from "../shared/notifications.js";
import { setActionStatus } from "../services/notifications/notificationService.js";
import { accessDecided, accessRequested, closeOpenRequests } from "../services/notifications/boardEvents.js";

// Requests to join a private board, made by signed-in users without access.
// Only the board owner can approve or reject them.

// After a rejection the same user must wait this long before asking again.
export const REQUEST_COOLDOWN_MS = 60 * 60 * 1000;

const closedError = (request) =>
  new AppError(409, `This request was already ${request.status}`, "ACCESS_REQUEST_CLOSED", {
    status: request.status,
  });

// Requesting does not need access, so the board is loaded here rather than
// through requireBoardPermission.
const loadBoard = async (boardId) => {
  if (!mongoose.isValidObjectId(boardId)) throw badRequest("Invalid board ID");
  const board = await Board.findById(boardId).select("title ownerId");
  if (!board) throw notFound("Board not found");
  return board;
};

const latestRequest = (boardId, userId) =>
  AccessRequest.findOne({ boardId, requesterId: userId }).sort({ createdAt: -1 }).lean();

// When a rejected user may ask again, or null if they may now.
const cooldownUntil = (request) => {
  if (request?.status !== "rejected" || !request.decidedAt) return null;
  const until = new Date(request.decidedAt.getTime() + REQUEST_COOLDOWN_MS);
  return until > new Date() ? until : null;
};

// GET /api/boards/:id/access-requests/mine — the signed-in user's latest
// request for this board, so the "no access" page can show its status.
export const getMyAccessRequest = async (req, res) => {
  const board = await loadBoard(req.valid.params.id);
  const [role, request] = await Promise.all([
    roleOnBoard(board, req.user.id),
    latestRequest(board._id, req.user.id),
  ]);

  res.status(200).json({
    success: true,
    hasAccess: Boolean(role),
    request: request ? serializeAccessRequest(request) : null,
    retryAfter: cooldownUntil(request),
  });
};

// POST /api/boards/:id/access-requests { role, message }
export const requestAccess = async (req, res) => {
  const board = await loadBoard(req.valid.params.id);
  const userId = req.user.id;

  if (await roleOnBoard(board, userId)) {
    throw new AppError(409, "You already have access to this board", "ALREADY_MEMBER");
  }

  const invitation = await BoardInvitation.findOne({ boardId: board._id, inviteeId: userId, status: "pending" })
    .select("_id")
    .lean();
  if (invitation) {
    throw new AppError(409, "You have already been invited to this board. Check your notifications.", "INVITATION_PENDING", {
      invitationId: invitation._id.toString(),
    });
  }

  const previous = await latestRequest(board._id, userId);

  // Asking again while a request is open is not an error: it is the same request.
  if (previous?.status === "pending") {
    return res.status(200).json({
      success: true,
      message: "Your request is waiting for the owner",
      request: serializeAccessRequest(previous),
    });
  }

  const retryAfter = cooldownUntil(previous);
  if (retryAfter) {
    throw new AppError(429, "Your last request was declined. You can ask again later.", "ACCESS_REQUEST_COOLDOWN", {
      retryAfter,
    });
  }

  let request;
  try {
    request = await AccessRequest.create({
      boardId: board._id,
      requesterId: userId,
      role: req.body.role,
      message: req.body.message,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    // Sent twice at the same moment: return the one that was stored.
    const existing = await AccessRequest.findOne({ boardId: board._id, requesterId: userId, status: "pending" }).lean();
    return res.status(200).json({
      success: true,
      message: "Your request is waiting for the owner",
      request: serializeAccessRequest(existing),
    });
  }

  await accessRequested({ request, board, requester: req.user });

  res.status(201).json({
    success: true,
    message: "Request sent to the board owner",
    request: serializeAccessRequest(request),
  });
};

// DELETE /api/boards/:id/access-requests/mine — withdraw an open request.
export const cancelMyAccessRequest = async (req, res) => {
  const request = await AccessRequest.findOneAndUpdate(
    { boardId: req.valid.params.id, requesterId: req.user.id, status: "pending" },
    { $set: { status: "cancelled", decidedAt: new Date() } },
    { returnDocument: "after" }
  );

  if (!request) {
    throw notFound("You have no open request for this board");
  }

  await setActionStatus(ACTION_KINDS.ACCESS_REQUEST, request._id, "cancelled");

  res.status(200).json({ success: true, message: "Request withdrawn" });
};

// GET /api/boards/:id/access-requests — owner only: open requests.
export const listAccessRequests = async (req, res) => {
  const requests = await AccessRequest.find({ boardId: req.board._id, status: "pending" })
    .populate("requesterId", "name email")
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();

  res.status(200).json({
    success: true,
    requests: requests.filter((r) => r.requesterId).map(serializeAccessRequest),
  });
};

// Loads a request on a board the signed-in user owns. Anyone else gets 404.
const findOwnedRequest = async (req) => {
  const request = await AccessRequest.findById(req.valid.params.requestId);
  const board = request && (await Board.findById(request.boardId).select("title ownerId"));

  if (!request || !board || idString(board.ownerId) !== req.user.id) {
    throw notFound("Access request not found");
  }
  if (request.status !== "pending") {
    throw closedError(request);
  }
  return { request, board };
};

const closeRequest = async (request, status, set) => {
  const updated = await AccessRequest.findOneAndUpdate(
    { _id: request._id, status: "pending" },
    { $set: { status, decidedAt: new Date(), ...set } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw closedError(await AccessRequest.findById(request._id).lean());
  }
  return updated;
};

// POST /api/access-requests/:requestId/approve { role? } — owner only.
// The owner may grant a different role than the one requested.
export const approveAccessRequest = async (req, res) => {
  const { request, board } = await findOwnedRequest(req);
  const requester = await User.findById(request.requesterId).select("name").lean();

  if (!requester) {
    await closeRequest(request, "cancelled");
    await setActionStatus(ACTION_KINDS.ACCESS_REQUEST, request._id, "cancelled");
    throw notFound("This account no longer exists");
  }

  const grantedRole = req.body.role ?? request.role;
  const approved = await closeRequest(request, "approved", { role: grantedRole, decidedBy: req.user.id });
  const { role, joined } = await grantMembership({
    board,
    userId: requester._id,
    role: grantedRole,
    addedBy: req.user.id,
  });

  await closeOpenRequests({ board, userId: requester._id, except: { requestId: approved._id } });
  await accessDecided({
    request: approved,
    board,
    owner: req.user,
    approved: true,
    role,
    requester: { _id: requester._id, name: requester.name },
    joined,
  });

  res.status(200).json({
    success: true,
    message: `${requester.name} can now ${role === "editor" ? "edit" : "view"} this board`,
    request: serializeAccessRequest(approved),
  });
};

// POST /api/access-requests/:requestId/reject — owner only.
export const rejectAccessRequest = async (req, res) => {
  const { request, board } = await findOwnedRequest(req);
  const rejected = await closeRequest(request, "rejected", { decidedBy: req.user.id });

  await accessDecided({ request: rejected, board, owner: req.user, approved: false });

  res.status(200).json({ success: true, message: "Request declined", request: serializeAccessRequest(rejected) });
};
